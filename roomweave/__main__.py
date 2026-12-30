"""Run with python -m roomweave scan.obj --out results."""
import argparse
from pathlib import Path
from .engine import reconstruct
from .files import export_bundle

def main():
    parser=argparse.ArgumentParser(description="Draft orthogonal room faces and closed wall polylines from a single level.")
    parser.add_argument('mesh',type=Path)
    parser.add_argument('--out',type=Path,default=Path("results"))
    parser.add_argument('--up',choices=['auto','x','y','z'],default='auto')
    parser.add_argument('--yaw',type=float,default=None,help="Manual wall angle in degrees after axis conversion")
    parser.add_argument('--units',choices=['m','mm','cm','ft'],default='m')
    parser.add_argument('--exterior',type=float,default=.2,help="Exterior wall thickness in metres, 0.08 to 0.60")
    parser.add_argument('--gap',type=float,default=1.22,help="Largest break to bridge in metres, 0.35 to 2.00")
    parser.add_argument('--grid',type=float,default=.035,help="Raster resolution in metres, 0.025 to 0.060")
    parser.add_argument('--budget',type=int,default=345000,help="Number of area-weighted surface samples")
    args=parser.parse_args()
    try:
        scale={'m':1.,'cm':.01,'mm':.001,'ft':.3048}[args.units]
        doc,cloud=reconstruct(args.mesh,up=args.up,yaw=args.yaw,scale=scale,thickness=args.exterior,
                              gap=args.gap,resolution=args.grid,budget=args.budget)
        full=export_bundle(doc,cloud,args.out)
    except (ValueError,OSError,IndexError,KeyError,OverflowError) as exc:
        parser.error(str(exc))
    review=sum(q['review'] for r in doc['rooms'] for q in r['quality'])
    print(f"{len(doc['rooms'])} rooms, {len(full['walls'])} closed wall outlines, {doc['area_m2']:.2f} square metres.")
    print(f"{review} faces flagged for review. Inspect wall locations and openings before use.")
    print(f"Saved DXF, PNG, plan JSON and editable project to {args.out.resolve()}")

if __name__=='__main__':
    main()

