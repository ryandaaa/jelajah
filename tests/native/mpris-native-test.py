"""Exercise real GDBus interfaces on a temporary loopback D-Bus test session."""
import os,subprocess,tempfile,time,json,signal
from pathlib import Path
root=Path(__file__).resolve().parents[2]
app=Path(os.environ.get('JELAJAH_TEST_APP',str(root/'stage/opt/jelajah/resources/app')))
base=Path(tempfile.mkdtemp(prefix='mpris-test-'));home=base/'home';home.mkdir(mode=0o700)
conf=base/'bus.conf';conf.write_text('''<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd"><busconfig><type>session</type><listen>tcp:host=127.0.0.1,port=0</listen><auth>DBUS_COOKIE_SHA1</auth><policy context="default"><allow send_destination="*"/><allow receive_sender="*"/><allow own="*"/></policy></busconfig>''')
env=dict(os.environ,HOME=str(home))
bus=subprocess.check_output(['dbus-daemon','--config-file='+str(conf),'--print-address=1','--print-pid=1','--fork'],env=env,text=True).splitlines()
env['DBUS_SESSION_BUS_ADDRESS']=bus[0];pid=int(bus[1]);p=None
try:
 p=subprocess.Popen(['/usr/bin/python3',str(app/'main/desktop/mpris-bridge.py'),str(os.getpid())],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
 ready=p.stdout.readline();assert json.loads(ready)['ready'],ready
 p.stdin.write(json.dumps({'type':'update','row':{'id':'local-fixture','title':'Local track','artist':'Dummy artist','playing':True,'previous':True,'next':True}})+'\n');p.stdin.flush()
 name='org.mpris.MediaPlayer2.jelajah.instance'+str(os.getpid())
 def call(method,*args):return subprocess.check_output(['gdbus','call','--session','--dest',name,'--object-path','/org/mpris/MediaPlayer2','--method',method,*args],env=env,text=True,timeout=5)
 time.sleep(.3)
 assert 'Local track' in call('org.freedesktop.DBus.Properties.Get','org.mpris.MediaPlayer2.Player','Metadata')
 assert 'Playing' in call('org.freedesktop.DBus.Properties.Get','org.mpris.MediaPlayer2.Player','PlaybackStatus')
 call('org.mpris.MediaPlayer2.Player.PlayPause')
 assert json.loads(p.stdout.readline())=={'action':'toggle','id':'local-fixture'}
 call('org.mpris.MediaPlayer2.Player.Next')
 assert json.loads(p.stdout.readline())=={'action':'next','id':'local-fixture'}
 print('PASS actual isolated MPRIS D-Bus metadata and PlayPause/Next messages; no real audio or desktop bus used',flush=True)
finally:
 if p:
  try:p.stdin.write('{"type":"shutdown"}\n');p.stdin.flush();p.wait(timeout=3)
  except: p.kill();p.wait()
  err=p.stderr.read()
  if err:print(err)
 try:os.kill(pid,signal.SIGTERM)
 except:pass
