"""Disposable Freedesktop notification server for desktop QA (Linux, python3-gi)."""
import json,sys
from gi.repository import Gio, GLib
p=sys.argv[1]
xml='''<node><interface name="org.freedesktop.Notifications">
<method name="GetCapabilities"><arg type="as" direction="out"/></method>
<method name="GetServerInformation"><arg type="s" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/></method>
<method name="Notify"><arg type="s" direction="in"/><arg type="u" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="as" direction="in"/><arg type="a{sv}" direction="in"/><arg type="i" direction="in"/><arg type="u" direction="out"/></method>
<method name="CloseNotification"><arg type="u" direction="in"/></method>
<signal name="NotificationClosed"><arg type="u"/><arg type="u"/></signal><signal name="ActionInvoked"><arg type="u"/><arg type="s"/></signal></interface></node>'''
counter=0
def method(conn,sender,obj,iface,name,params,invocation):
 global counter
 if name=='GetCapabilities':invocation.return_value(GLib.Variant('(as)',(['body','actions'],)))
 elif name=='GetServerInformation':invocation.return_value(GLib.Variant('(ssss)',('Jelajah Test','Local fixture','1','1.2')))
 elif name=='Notify':
  app,replaces,icon,title,body,actions,hints,expiry=params.unpack()
  counter+=1
  with open(p,'a') as f:f.write(json.dumps({'title':title,'body':body,'app':app})+'\n')
  invocation.return_value(GLib.Variant('(u)',(counter,)))
 elif name=='CloseNotification':invocation.return_value(GLib.Variant('()',()))
 else:invocation.return_dbus_error('org.freedesktop.DBus.Error.UnknownMethod',name)
conn=Gio.bus_get_sync(Gio.BusType.SESSION,None)
conn.register_object('/org/freedesktop/Notifications',Gio.DBusNodeInfo.new_for_xml(xml).interfaces[0],method,None,None)
conn.call_sync('org.freedesktop.DBus','/org/freedesktop/DBus','org.freedesktop.DBus','RequestName',GLib.Variant('(su)',('org.freedesktop.Notifications',0)),None,Gio.DBusCallFlags.NONE,3000,None)
print('READY',flush=True);GLib.MainLoop().run()
