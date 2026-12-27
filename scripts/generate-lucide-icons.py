"""Generate the small offline Jelajah icon subset from the pinned official archive."""
import base64, hashlib, json, pathlib, re, sys, tarfile, xml.etree.ElementTree as ET
VERSION='1.96.0'
INTEGRITY='xjj8LLed8VFbH0iG45D7SCUkA/kZbGWP0vCwsufIeZE2TaGMJ4b8yKMY6dguauvTaNpliK1ofjAfiIuHY0USzQ=='
MAP={
 'split':'columns-2','swap':'arrow-left-right','zoom':'zoom-in','minus':'minus',
 'puzzle':'puzzle','shield':'shield-check','check':'check','edit':'pencil',
 'sidebar':'panel-left','back':'chevron-left','forward':'chevron-right',
 'reload':'refresh-cw','plus':'plus','close':'x','search':'search','globe':'globe',
 'home':'house','book':'book-open','image':'image','pin':'pin','history':'history',
 'bookmark':'bookmark','settings':'settings','more':'ellipsis','external':'external-link',
 'arrow':'arrow-right','copy':'copy','trash':'trash-2','moon':'moon','folder':'folder',
 'download':'download','volume':'volume-2','muted':'volume-x','up':'chevron-up',
 'down':'chevron-down','key':'key-round','music':'music','play':'play','pause':'pause',
 'previous':'skip-back','next':'skip-forward','file':'file','fileText':'file-text',
 'filePdf':'file-type-2','fileArchive':'file-archive','fileVideo':'file-video',
 'filePackage':'package','fileCode':'file-code','fileTable':'file-spreadsheet',
 'grid':'grid-3x3',
}
archive=pathlib.Path(sys.argv[1])
dest=pathlib.Path(sys.argv[2]) if len(sys.argv)>2 else pathlib.Path(__file__).resolve().parents[1]/'app/renderer/shared'
assert base64.b64encode(hashlib.sha512(archive.read_bytes()).digest()).decode()==INTEGRITY
paths={}
with tarfile.open(archive) as t:
 for alias,n in MAP.items():
  svg=t.extractfile(f'package/icons/{n}.svg').read().decode()
  root=ET.fromstring(svg)
  assert root.attrib['viewBox']=='0 0 24 24'
  for x in root:
   assert x.tag.rsplit('}',1)[-1] in {'path','circle','rect','line','polyline','polygon','ellipse'}, (n,x.tag)
   assert all(k in {'d','cx','cy','r','x','y','width','height','rx','ry','x1','y1','x2','y2','points','fill','stroke','stroke-width','stroke-linecap','stroke-linejoin'} for k in x.attrib), (n,x.attrib)
  inner=re.search(r'<svg\b[^>]*>(.*?)</svg>',svg,re.S).group(1)
  paths[alias]=re.sub(r'>\s+<','><',inner.strip())
 (dest/'LUCIDE-LICENSE.txt').write_bytes(t.extractfile('package/LICENSE').read())
js="""/* Generated from lucide-static@1.96.0; ISC / MIT. See LUCIDE-LICENSE.txt. */
(function(root){'use strict';
const source=Object.freeze(%s);
const paths=Object.freeze(Object.assign(Object.create(null),%s));
function icon(name){const key=Object.hasOwn(paths,name)?name:'file';return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-lucide="'+source[key]+'">'+paths[key]+'</svg>'}
const api=Object.freeze({paths,source,icon,version:'1.96.0'});
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.JelajahLucide=api;
})(globalThis);
"""%(json.dumps(MAP,ensure_ascii=False,separators=(',',':')),json.dumps(paths,ensure_ascii=False,separators=(',',':')))
(dest/'lucide-icons.js').write_text(js)
print('Bundled',len(paths),'official Lucide icons;',len(js.encode()),'bytes')
