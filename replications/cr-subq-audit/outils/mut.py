import sys,os,shutil,subprocess,glob
sys.path.insert(0,'/n4lib'); import commun as c
for rel in sys.argv[1:]:
    src=c.source(rel)
    os.makedirs('/tmp/work',exist_ok=True)
    for f in glob.glob('/tmp/work/*'): 
        shutil.rmtree(f) if os.path.isdir(f) else os.remove(f)
    name=os.path.basename(rel); open('/tmp/work/'+name,'w').write(src); open('/tmp/work/clerk.toml','w').close()
    ms=c.mutants(rel)
    surv=[]
    for m in ms:
        i,d,o,n=(m['id'],m['description'],m['old'],m['new']) if isinstance(m,dict) else m
        assert src.count(o)>=1
        open('/tmp/work/'+name,'w').write(src.replace(o,n,1))
        p=subprocess.run(['clerk','test','.'],cwd='/tmp/work',capture_output=True,text=True)
        if p.returncode==0: surv.append((d,n.strip()[-230:]))
    print(name,len(ms)-len(surv),'/',len(ms))
    for s in surv: print('   survivant',s)
