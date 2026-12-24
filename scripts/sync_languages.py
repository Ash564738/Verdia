"""Generate self-contained client dictionaries from the shared content files."""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def read(name):
    return json.loads((ROOT / name).read_text(encoding='utf-8'))

def build():
    en = read('app/catalog.json')
    vi = read('app/catalog.vi.json')
    labels = {}
    terms = {**read('i18n/vi.json'), **read('i18n/extra.json')}
    with (ROOT / 'data/registry/canonical_classes.csv').open(encoding='utf-8-sig') as stream:
        for row in csv.DictReader(stream):
            key = row['canonical_class_id']
            eng, viet = en[key], vi[key]
            labels[row['model_label']] = key
            labels[eng['code']] = key
            for field in ('plant','name','symptoms','conditions','treatment','prevention','pathogen'):
                if not viet[field].strip():
                    raise ValueError((key,field))
                terms[eng[field]] = viet[field]
    if set(labels.values()) != set(vi) or set(en) != set(vi):
        raise ValueError('Inconsistent registry')
    return {'terms':terms, 'labels':labels, 'vi':vi,
            'en':{k:{'name':v['name'],'plant':v['plant']} for k,v in en.items()}}

if __name__ == '__main__':
    content = json.dumps(build(), ensure_ascii=False, indent=2)+'\n'
    for client in ('frontend','mobile'):
        dest = ROOT / client / 'src'
        (dest / 'languages.json').write_text(content, encoding='utf-8')
        (dest / 'language.ts').write_bytes((ROOT / 'i18n/language.ts').read_bytes())
