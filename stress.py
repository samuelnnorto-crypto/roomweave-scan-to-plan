"""Repeatable development checks on two layouts with varied nuisance parameters."""
import csv,tempfile
from pathlib import Path
from roomweave import reconstruct
from fixtures import generate
from verify import controlled

def stress(out):
    settings=[(-39.2,.004,.05),(9.8,.008,.08),(33.7,.010,.12),(-11.6,.014,.16),
              (44.0,.018,.20),(66.8,.021,.24),(111.2,.025,.26),(-86.1,.030,.28)]
    records=[]
    with tempfile.TemporaryDirectory() as td:
        for name in ['courtyard','gallery']:
            for j,(angle,noise,loss) in enumerate(settings):
                axes=['y','z'][j%2]
                args=dict(yaw=angle,noise=noise,loss=loss,up=axes,seed=7800+j)
                path,ref=generate(name,td,**args)
                row=dict(name=name,**args,expected=len(ref["rooms"]),detected=0,matched=0,
                         perimeter_share_50mm=0,p95_distance_mm=None,max_distance_mm=None,error='')
                try:
                    doc,_=reconstruct(path)
                    metrics=controlled(doc,ref)
                    row.update(detected=len(doc['rooms']),matched=metrics['matched'],
                               perimeter_share_50mm=metrics['reference_perimeter_within_50mm'],
                               p95_distance_mm=metrics['p95_bidirectional_mm'],
                               max_distance_mm=metrics['worst_bidirectional_mm'])
                except ValueError as e:row['error']=str(e)
                records.append(row)
                print(name,j,row['detected'],row['matched'],row['max_distance_mm'],row['error'],flush=True)
    with Path(out).open('w',encoding='utf8',newline='') as fp:
        w=csv.DictWriter(fp,fieldnames=records[0].keys());w.writeheader();w.writerows(records)
if __name__=='__main__':stress('synthetic-stress.csv')

