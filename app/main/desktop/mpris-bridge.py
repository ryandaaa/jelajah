#!/usr/bin/python3
"""Optional local MPRIS bridge. No network or persistent data."""
import sys,json,hashlib
from gi.repository import Gio,GLib
ROOT='org.mpris.MediaPlayer2'
PLAYER=ROOT+'.Player'
PATH='/org/mpris/MediaPlayer2'
pid=int(sys.argv[1])
name=ROOT+'.jelajah.instance'+str(pid)
bus=Gio.bus_get_sync(Gio.BusType.SESSION,None)
dbus='org.freedesktop.DBus'
def call(method,params=None,signature=None):
 return bus.call_sync(dbus,'/org/freedesktop/DBus',dbus,method,params,GLib.VariantType.new(signature) if signature else None,Gio.DBusCallFlags.NONE,1800,None)
# Chromium/Electron may already implement MPRIS. Avoid a duplicate player.
for n in call('ListNames',None,'(as)').unpack()[0]:
 if n.startswith(ROOT+'.') and n!=name:
  try:
   owner=call('GetConnectionUnixProcessID',GLib.Variant('(s)',(n,)),'(u)').unpack()[0]
   if owner==pid:
    print(json.dumps({'native':True}),flush=True);sys.exit(0)
  except GLib.Error:pass
owned=call('RequestName',GLib.Variant('(su)',(name,4)),'(u)').unpack()[0]
if owned!=1:sys.exit(0)
root_properties={'CanQuit':'b','CanRaise':'b','HasTrackList':'b','Identity':'s','DesktopEntry':'s','SupportedUriSchemes':'as','SupportedMimeTypes':'as'}
player_properties={'PlaybackStatus':'s','LoopStatus':'s','Rate':'d','Shuffle':'b','Metadata':'a{sv}','Volume':'d','Position':'x','MinimumRate':'d','MaximumRate':'d','CanGoNext':'b','CanGoPrevious':'b','CanPlay':'b','CanPause':'b','CanSeek':'b','CanControl':'b'}
xml='<node><interface name="'+ROOT+'"><method name="Raise"/><method name="Quit"/>'+''.join(f'<property name="{k}" type="{v}" access="read"/>' for k,v in root_properties.items())+'</interface><interface name="'+PLAYER+'">'+''.join(f'<method name="{m}"/>' for m in ['Next','Previous','Pause','PlayPause','Stop','Play'])+'<method name="Seek"><arg direction="in" type="x" name="Offset"/></method><method name="SetPosition"><arg direction="in" type="o" name="TrackId"/><arg direction="in" type="x" name="Position"/></method><method name="OpenUri"><arg direction="in" type="s" name="Uri"/></method>'+''.join(f'<property name="{k}" type="{v}" access="read"/>' for k,v in player_properties.items())+'</interface></node>'
node=Gio.DBusNodeInfo.new_for_xml(xml);loop=GLib.MainLoop();state={}
def values():
 metadata={}
 if state.get('id'):
  digest=hashlib.sha256((state['id']+state.get('title','')+state.get('artist','')).encode()).hexdigest()[:24]
  metadata={'mpris:trackid':GLib.Variant('o',PATH+'/Track/t'+digest),'xesam:title':GLib.Variant('s',state.get('title','')),'xesam:artist':GLib.Variant('as',[state.get('artist','')])}
 return {'PlaybackStatus':'Playing' if state.get('playing') else 'Paused' if state.get('id') else 'Stopped','LoopStatus':'None','Rate':1.0,'Shuffle':False,'Metadata':metadata,'Volume':1.0,'Position':0,'MinimumRate':1.0,'MaximumRate':1.0,'CanGoNext':bool(state.get('next')),'CanGoPrevious':bool(state.get('previous')),'CanPlay':bool(state.get('id')),'CanPause':bool(state.get('id')),'CanSeek':False,'CanControl':bool(state.get('id'))}
def prop(connection,sender,path,iface,key):
 if iface==ROOT:
  vals={'CanQuit':False,'CanRaise':True,'HasTrackList':False,'Identity':'Jelajah','DesktopEntry':'jelajah','SupportedUriSchemes':['https','http'],'SupportedMimeTypes':[]}
  return GLib.Variant(root_properties[key],vals[key])
 return GLib.Variant(player_properties[key],values()[key])
def method(connection,sender,path,iface,m,args,invocation):
 actions={'Raise':'raise','PlayPause':'toggle','Play':'play','Pause':'pause','Stop':'pause','Next':'next','Previous':'previous'}
 action=actions.get(m)
 if action and (m=='Raise' or state.get('id')):
  print(json.dumps({'action':action,'id':state.get('id','')}),flush=True);invocation.return_value(None)
 else:invocation.return_dbus_error('org.freedesktop.DBus.Error.NotSupported','Action unavailable')
for iface in node.interfaces:bus.register_object(PATH,iface,method,prop,None)
def message(stream,condition):
 line=stream.readline()
 if not line:loop.quit();return False
 try:
  obj=json.loads(line)
  if obj.get('type')=='shutdown':loop.quit();return False
  if obj.get('type')=='update':
   state.clear();r=obj.get('row') or {}
   for k in ['id','title','artist']:state[k]=str(r.get(k,''))[:200]
   for k in ['playing','next','previous']:state[k]=bool(r.get(k))
   changed={k:GLib.Variant(player_properties[k],v) for k,v in values().items()}
   bus.emit_signal(None,PATH,'org.freedesktop.DBus.Properties','PropertiesChanged',GLib.Variant('(sa{sv}as)',(PLAYER,changed,[])))
 except (ValueError,TypeError,GLib.Error):pass
 return True
GLib.io_add_watch(sys.stdin,GLib.PRIORITY_DEFAULT,GLib.IO_IN|GLib.IO_HUP,message)
print(json.dumps({'ready':True}),flush=True)
loop.run()
