#!/usr/bin/env python3
"""Build isolated POD interiors using the historical PHP -> ODT -> Writer route."""
import argparse
import json
import shutil
import subprocess
import tempfile
import time
import zipfile
from pathlib import Path
from lxml import etree as E

ROOT = Path(__file__).resolve().parents[1]
NS = {k: 'urn:oasis:names:tc:opendocument:xmlns:' + v + ':1.0' for k, v in
      [('style','style'),('text','text'),('fo','xsl-fo-compatible'),('table','table'),
       ('office','office'),('draw','drawing'),('svg','svg-compatible')]}
NS['xlink'] = 'http://www.w3.org/1999/xlink'
def q(s):
    a,b=s.split(':'); return '{'+NS[a]+'}'+b

def latin_native(files):
    """Use Writer page columns instead of sections containing page-master changes."""
    import copy
    content=E.fromstring(files['content.xml']); styles=E.fromstring(files['styles.xml'])
    auto=content.find('office:automatic-styles',NS)
    definitions={s.get(q('style:name')):s for r in [styles,content] for s in r.findall('.//style:style',NS)}
    layouts={s.get(q('style:name')):s for s in styles.findall('.//style:page-layout',NS)}
    masters=styles.find('office:master-styles',NS)
    for master in list(masters):
        name=master.get(q('style:name')); layout=layouts[master.get(q('style:page-layout-name'))]
        new=copy.deepcopy(layout); newname='LatinLayout'+name;new.set(q('style:name'),newname)
        props=new.find('style:page-layout-properties',NS)
        cols=props.find('style:columns',NS)
        if cols is not None:props.remove(cols)
        cols=E.SubElement(props,q('style:columns'),{q('fo:column-count'):'2',q('fo:column-gap'):'0.2in'})
        for _ in range(2):E.SubElement(cols,q('style:column'),{q('style:rel-width'):'1*',q('fo:start-indent'):'0in',q('fo:end-indent'):'0in'})
        layout.getparent().append(new)
        newmaster=copy.deepcopy(master);newmaster.set(q('style:name'),name+'Columns');newmaster.set(q('style:page-layout-name'),newname);masters.append(newmaster)
    body=content.find('office:body/office:text',NS); current='Body'; serial=0
    def switch(el, master):
        nonlocal serial
        serial+=1; old=el.get(q('text:style-name'),'Spacer'); newname='LatinFlow'+str(serial)
        E.SubElement(auto,q('style:style'),{q('style:name'):newname,q('style:family'):'paragraph',q('style:parent-style-name'):old,q('style:master-page-name'):master})
        el.set(q('text:style-name'),newname)
    for el in list(body):
        if el.tag!=q('text:section'):
            st=definitions.get(el.get(q('text:style-name')))
            if st is not None and st.get(q('style:master-page-name')): current=st.get(q('style:master-page-name'))
            continue
        columns=not bool(el.findall('.//table:table',NS))
        pos=body.index(el); started=False
        for child in list(el):
            st=definitions.get(child.get(q('text:style-name')))
            master=st.get(q('style:master-page-name')) if st is not None else None
            if master: current=master
            if child.tag==q('text:p') and (not started or master):
                switch(child,current+('Columns' if columns else ''));started=True
            body.insert(pos,child);pos+=1
        end=E.Element(q('text:p'),{q('text:style-name'):'Spacer'});switch(end,current);body.insert(pos,end)
        body.remove(el)
    files['content.xml']=E.tostring(content,encoding='UTF-8',xml_declaration=True)
    files['styles.xml']=E.tostring(styles,encoding='UTF-8',xml_declaration=True)

def prepare(src, dst, large, width, height, size, inside, font="FreeSerif", layout="parallel", latin=True):
    with zipfile.ZipFile(src) as z:
        files = {n:z.read(n) for n in z.namelist()}
    if latin: latin_native(files)
    for name in ['content.xml','styles.xml']:
        doc=E.fromstring(files[name])
        # Give all page masters the chosen trim, including the otherwise A4 Standard master.
        for p in doc.findall('.//style:page-layout-properties', NS):
            for key,val in [('page-width',width),('page-height',height),('margin-left',inside),
                            ('margin-right',.5 if large else .3),
                            ('margin-top',.5 if large else .3),('margin-bottom',.5 if large else .3)]:
                p.set(q('fo:'+key),f'{val}in')
        # ODF requires actual object dimensions; "auto" can export an invisible calendar.
        for frame in doc.findall('.//draw:frame',NS):
            if frame.get(q('draw:name')) == 'Object2':
                frame.set(q('svg:width'),f'{width-inside-(.5 if large else .3)}in')
                frame.set(q('svg:height'),f'{min(height-1.5, (width-inside-(.5 if large else .3))*1.5)}in')
        # Embed linked illustrations so release ODTs are portable.
        for img in doc.findall('.//draw:image',NS):
            href=img.get(q('xlink:href'),'')
            if 'Images/' in href:
                image=ROOT/'b/Images'/href.split('Images/')[-1]
                if image.is_file():
                    target='Pictures/'+image.name
                    files[target]=image.read_bytes(); img.set(q('xlink:href'),target)
        if not large:
            # KDP black-ink interior: preserve italic rubrics, but avoid pale gray red text.
            for prop in doc.findall('.//style:text-properties',NS):
                if q('fo:color') in prop.attrib: prop.set(q('fo:color'),'#000000')
        if not large and not latin:
            # The bilingual text uses tables, not section columns. Keep its TOC
            # single-column to avoid Writer's legacy column-layout hang.
            for cols in doc.findall('.//style:columns',NS):
                cols.set(q('fo:column-count'),'1')
                cols.set(q('fo:column-gap'),'0in')
                for child in list(cols): cols.remove(child)
        if large:
            # Consecutive full-width Latin/English paragraphs avoid very narrow large-type columns.
            for table in (list(doc.findall('.//table:table',NS)) if layout == 'interleaved' else []):
                if table.get(q('table:style-name'),'').startswith('TableParallel'):
                    parent=table.getparent(); pos=parent.index(table)
                    for row in table.findall('table:table-row',NS):
                        for cell in row.findall('table:table-cell',NS):
                            for child in list(cell):
                                parent.insert(pos,child); pos+=1
                    parent.remove(table)
            for header in doc.findall('.//style:header',NS)+doc.findall('.//style:header-left',NS):
                for p in header.findall('.//text:p',NS): p.set(q('text:style-name'),'PageHeader')
            for col in doc.findall('.//style:columns',NS):
                col.set(q('fo:column-count'),'1'); col.set(q('fo:column-gap'),'0in')
                for child in list(col): col.remove(child)
            for drop in doc.findall('.//style:drop-cap',NS): drop.getparent().remove(drop)
            for face in doc.findall('.//style:font-face',NS):
                if face.get(q('style:name')) != 'Times VR':
                    face.set(q('svg:font-family'),font)
            for prop in doc.findall('.//style:text-properties',NS):
                old=prop.get(q('fo:font-size'))
                if old and old.endswith('pt'):
                    n=float(old[:-2]); prop.set(q('fo:font-size'),f'{min(26,n*size/9)}pt' if n>4 else old)
                prop.set(q('style:text-scale'),'100%')
                prop.set(q('fo:color'),'#000000')
                prop.set(q('fo:font-style'),'normal')
                if q('style:text-position') in prop.attrib: del prop.attrib[q('style:text-position')]
            for prop in doc.findall('.//style:paragraph-properties',NS):
                if prop.get(q('fo:text-align'))=='justify': prop.set(q('fo:text-align'),'start')
            for sty in doc.findall('.//style:style',NS):
                if sty.get(q('style:name')) in {'PageHeader'}:
                    props=sty.find('style:text-properties',NS)
                    if props is None: props=E.SubElement(sty,q('style:text-properties'))
                    props.set(q('fo:font-size'),'10.5pt')
                if sty.get(q('style:name'))=='Body':
                    p=sty.find('style:paragraph-properties',NS); p.set(q('fo:line-height'),'100%')
        # Automatic table names were also reused by the old exporter.
        for i,t in enumerate(doc.findall('.//table:table',NS)):
            t.set(q('table:name'),f'PrintTable{i}')
        files[name]=E.tostring(doc,xml_declaration=True,encoding='UTF-8')
    manifest=E.fromstring(files['META-INF/manifest.xml'])
    m='urn:oasis:names:tc:opendocument:xmlns:manifest:1.0'
    for n in files:
        if n.startswith('Pictures/'):
            E.SubElement(manifest,'{'+m+'}file-entry',{'{'+m+'}full-path':n,'{'+m+'}media-type':'image/png'})
    files['META-INF/manifest.xml']=E.tostring(manifest,xml_declaration=True,encoding='UTF-8')
    with zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('mimetype','application/vnd.oasis.opendocument.text',compress_type=zipfile.ZIP_STORED)
        for n,data in files.items():
            if n!='mimetype': z.writestr(n,data)

def export(path, profile, update_links=True):
    import uno
    from com.sun.star.beans import PropertyValue as P
    pipe='brevrom_print_'+str(__import__('os').getpid())
    proc=subprocess.Popen(['libreoffice','-env:UserInstallation='+profile.as_uri(),
        '--headless','--accept=pipe,name='+pipe+';urp;StarOffice.ServiceManager', '--norestore'],
        stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        resolver=uno.getComponentContext().ServiceManager.createInstanceWithContext(
            'com.sun.star.bridge.UnoUrlResolver',uno.getComponentContext())
        for _ in range(100):
            try: ctx=resolver.resolve('uno:pipe,name='+pipe+';urp;StarOffice.ComponentContext'); break
            except Exception: time.sleep(.2)
        else: raise RuntimeError('Writer did not start')
        desktop=ctx.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop',ctx)
        print('Loading',path.name,flush=True)
        doc=desktop.loadComponentFromURL(path.as_uri(),'_blank',0,(P('Hidden',0,True,0),P('UpdateDocMode',0,3,0)))
        if doc is None: raise RuntimeError(f'Writer could not open {path}; check for an existing document lock')
        print('Updating links and contents',flush=True)
        if update_links: doc.updateLinks()
        print('Refreshing pagination',flush=True)
        doc.refresh()
        for pass_number in range(4):
            print(f'Updating contents pass {pass_number+1}',flush=True)
            for i in range(doc.DocumentIndexes.Count): doc.DocumentIndexes.getByIndex(i).update()
            doc.TextFields.refresh()
        doc.store()
        print('Exporting PDF',flush=True)
        doc.storeToURL(path.with_suffix('.pdf').as_uri(),(P('FilterName',0,'writer_pdf_Export',0),
            P('FilterData',0,uno.Any('[]com.sun.star.beans.PropertyValue',(
                P('IsSkipEmptyPages',0,False,0),P('ExportBookmarks',0,True,0))),0)))
        print('Exported',path.with_suffix('.pdf'),flush=True)
        doc.close(True); desktop.terminate()
    finally:
        try: proc.wait(timeout=10)
        except subprocess.TimeoutExpired: proc.terminate(); proc.wait()

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--edition',choices=['standard','latin','large'],required=True)
    p.add_argument('--width',type=float,default=None); p.add_argument('--height',type=float,default=None)
    p.add_argument('--font-size',type=float,default=16); p.add_argument('--inside',type=float,default=None)
    p.add_argument('--font',default='FreeSerif'); p.add_argument('--layout',choices=['parallel','interleaved'],default='parallel')
    p.add_argument('--container',default='brevrom'); p.add_argument('--name')
    a=p.parse_args(); large=a.edition=='large'
    width=a.width or (8.5 if large else 5.5); height=a.height or (11 if large else 8.5)
    a.inside = a.inside if a.inside is not None else (1 if large else .875)
    out=ROOT/'b/output/print'; out.mkdir(parents=True,exist_ok=True)
    name=a.name or {'large':'large-print','latin':'latin-only','standard':'bilingual-standard'}[a.edition]
    with tempfile.TemporaryDirectory(prefix='brevrom-print-') as tmp:
        work=Path(tmp); src=work/'b'
        shutil.copytree(ROOT/'b',src,ignore=shutil.ignore_patterns('output'))
        (src/'output').mkdir()
        (src/'render.php').write_text("<?php $_GET="+ ("['x'=>'1']" if a.edition == 'latin' else '[]') + "; require 'index.php';")
        image=json.loads(subprocess.check_output(['podman','inspect',a.container]))[0]['Image']
        result=subprocess.run(['podman','run','--rm','--userns=keep-id:uid=82,gid=82','--user','0:0',
            '-v',f'{src}:/book','-w','/book','--entrypoint','php',image,'-d','memory_limit=1G','render.php'],
            stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        (out/(name+'-render.log')).write_bytes(result.stdout+result.stderr)
        result.check_returncode()
        prepare(src/'output/b.odt',out/(name+'.odt'),large,width,height,a.font_size,a.inside,a.font,a.layout,latin=a.edition=='latin')
        profile=work/'lo'
        subprocess.run(['unopkg','add','-env:UserInstallation='+profile.as_uri(),str(ROOT/'b/hyph/dict_la-va-github.oxt')],check=True,stdout=subprocess.DEVNULL)
        export(out/(name+'.odt'),profile,update_links=large)
if __name__=='__main__': main()
