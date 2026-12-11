#!/usr/bin/env python3
"""Lit un enregistrement de mouvements de la montre (.hxm, téléchargé depuis Supabase › Storage › motion)
et l'écrit en CSV : t_ms, ax, ay, az (mg), rx, ry, rz (mrad/s), gx, gy, gz (mg).
Usage : python3 mouvements-decode.py fichier.hxm [sortie.csv]
Compression : « zlib » d'Apple = DEFLATE brut (sans en-tête)."""
import json, struct, sys, zlib

def decode(data):
    try: data = zlib.decompress(data, -15)
    except zlib.error:
        try: data = zlib.decompress(data)
        except zlib.error: pass          # fichier non compressé
    n = struct.unpack_from('<I', data, 0)[0]
    head = json.loads(data[4:4 + n])
    rows, off, size = [], 4 + n, struct.calcsize('<I9h')
    while off + size <= len(data):
        rows.append(struct.unpack_from('<I9h', data, off)); off += size
    return head, rows

if __name__ == '__main__':
    head, rows = decode(open(sys.argv[1], 'rb').read())
    print(json.dumps(head, ensure_ascii=False), f'{len(rows)} mesures, {rows[-1][0] / 1000:.0f} s' if rows else '', file=sys.stderr)
    out = open(sys.argv[2], 'w') if len(sys.argv) > 2 else sys.stdout
    out.write('t_ms,ax,ay,az,rx,ry,rz,gx,gy,gz\n')
    for r in rows: out.write(','.join(map(str, r)) + '\n')
