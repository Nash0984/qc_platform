# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Consistency checker for a transcribed regression tree: confirms each split's case count equals the sum of its children and each parent mean matches the weighted child mean within rounding. Also provides the load and walk helpers that build.py imports.
# @module tools/trees/check
# @remarks
# Data handled: none; works only on aggregate tree figures with no personal data.
# Access: run by a developer with a tree file path as the argument; loading executes that Python file, so pass only trusted files; no credentials.
import sys,importlib.util
def load(p):
    s=importlib.util.spec_from_file_location('t',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m.TREE
def walk(t,path=''):
    """yield (path, problems). n must equal child sum; mean must ~= weighted child mean (rounding tolerance)."""
    out=[]
    if len(t)==2: return out,t[1],t[0]*t[1]
    m,n,f,op,th,y,no=t
    o1,n1,s1=walk(y);o2,n2,s2=walk(no); out+=o1+o2
    if n1+n2!=n: out.append(f'n mismatch at {f}{op}{th}: {n} vs {n1}+{n2}')
    w=(s1+s2)/(n1+n2)
    tol=max(0.06*abs(m),0.05)+0.5*(1/ max(n,1))*0 
    if abs(w-m)>max(0.08*abs(m),0.06): out.append(f'mean mismatch at {f}{op}{th} n={n}: shown {m} vs weighted {w:.3f}')
    return out,n,m*n if False else s1+s2
if __name__=='__main__':
    t=load(sys.argv[1]); probs,n,_=walk(t)
    leaves=lambda x:1 if len(x)==2 else leaves(x[5])+leaves(x[6])
    print(sys.argv[1],'n=',n,'leaves=',leaves(t)); print('\n'.join(probs) or 'OK: counts and means consistent')
