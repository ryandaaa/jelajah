#!/usr/bin/python3
"""Bounded Freedesktop notification helper. Text over stdin, no shell or files."""
import json, signal, sys
from gi.repository import Gio, GLib

DEST = 'org.freedesktop.Notifications'
PATH = '/org/freedesktop/Notifications'

def output(value):
    print(value, flush=True)

def main():
    # Only local browser process supplies this single bounded request.
    raw = sys.stdin.buffer.readline(16385)
    if not raw or len(raw) > 16384:
        return 1
    data = json.loads(raw)
    title, body = data.get('title'), data.get('body')
    if not isinstance(title, str) or not isinstance(body, str) or len(title)>256 or len(body)>7200:
        return 1
    if '\0' in title or '\0' in body:
        return 1
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    owner = bus.call_sync('org.freedesktop.DBus', '/org/freedesktop/DBus',
        'org.freedesktop.DBus', 'GetNameOwner', GLib.Variant('(s)', (DEST,)),
        GLib.VariantType.new('(s)'), Gio.DBusCallFlags.NONE, 1000, None).unpack()[0]
    loop = GLib.MainLoop()
    notice_id = None
    closed = False

    def close():
        nonlocal closed
        if notice_id and not closed:
            closed = True
            try:
                bus.call_sync(owner, PATH, DEST, 'CloseNotification',
                    GLib.Variant('(u)', (notice_id,)), None, Gio.DBusCallFlags.NONE, 1000, None)
            except GLib.Error:
                pass
        loop.quit()
        return GLib.SOURCE_REMOVE

    def action(_conn, _sender, _path, _iface, name, params, _user):
        nonlocal closed
        values = params.unpack()
        if not values or values[0] != notice_id:
            return
        if name == 'ActionInvoked' and values[1] == 'default':
            output('default')
            close()
        elif name == 'NotificationClosed':
            closed = True
            loop.quit()

    watch = bus.signal_subscribe(owner, DEST, None, PATH, None,
                                Gio.DBusSignalFlags.NONE, action, None)
    hints = {'urgency': GLib.Variant('y', 1)}
    if data.get('silent') is True:
        hints['suppress-sound'] = GLib.Variant('b', True)
    try:
        notice_id = bus.call_sync(owner, PATH, DEST, 'Notify',
            GLib.Variant('(susssasa{sv}i)', ('Jelajah', 0, '', title, body,
                         ['default', 'Open'], hints, 15000)),
            GLib.VariantType.new('(u)'), Gio.DBusCallFlags.NONE, 1400, None).unpack()[0]
        if not notice_id:
            return 1
        output(str(notice_id))
        GLib.timeout_add(18000, close)
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGINT, close)
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, close)
        loop.run()
        return 0
    finally:
        bus.signal_unsubscribe(watch)

try:
    sys.exit(main())
except (GLib.Error, ValueError, TypeError, OSError, KeyError, ImportError):
    sys.exit(1)
