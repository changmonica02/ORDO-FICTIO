// Version 1 display taxonomy. Zero is unclassified; full Köppen code remains separate.
export const CLIMATE_CATALOG_VERSION=1;
export const CLIMATE_CATALOG=[
  {
    "id": 1,
    "key": "A",
    "label": "熱帶",
    "details": [
      {
        "id": 1,
        "key": "Af",
        "label": "熱帶雨林氣候",
        "majorId": 1
      },
      {
        "id": 2,
        "key": "Am",
        "label": "熱帶季風氣候",
        "majorId": 1
      },
      {
        "id": 3,
        "key": "Aw",
        "label": "熱帶莽原氣候",
        "majorId": 1
      }
    ]
  },
  {
    "id": 2,
    "key": "B",
    "label": "乾燥",
    "details": [
      {
        "id": 4,
        "key": "BW",
        "label": "沙漠氣候",
        "majorId": 2
      },
      {
        "id": 5,
        "key": "BS",
        "label": "半乾燥氣候",
        "majorId": 2
      }
    ]
  },
  {
    "id": 3,
    "key": "C",
    "label": "溫帶",
    "details": [
      {
        "id": 6,
        "key": "Cs",
        "label": "夏乾型溫帶氣候",
        "majorId": 3
      },
      {
        "id": 7,
        "key": "Cw",
        "label": "冬乾型溫帶氣候",
        "majorId": 3
      },
      {
        "id": 8,
        "key": "Cf",
        "label": "全年濕潤型溫帶氣候",
        "majorId": 3
      }
    ]
  },
  {
    "id": 4,
    "key": "D",
    "label": "冷帶",
    "details": [
      {
        "id": 9,
        "key": "Ds",
        "label": "夏乾型冷帶氣候",
        "majorId": 4
      },
      {
        "id": 10,
        "key": "Dw",
        "label": "冬乾型冷帶氣候",
        "majorId": 4
      },
      {
        "id": 11,
        "key": "Df",
        "label": "全年濕潤型冷帶氣候",
        "majorId": 4
      }
    ]
  },
  {
    "id": 5,
    "key": "E",
    "label": "極地",
    "details": [
      {
        "id": 12,
        "key": "ET",
        "label": "苔原氣候",
        "majorId": 5
      },
      {
        "id": 13,
        "key": "EF",
        "label": "冰原氣候",
        "majorId": 5
      }
    ]
  }
];
export function climateDetailForKoppen(code){if(typeof code!=='string')return undefined;const key=code==='As'?'Aw':code[0]==='B'||code[0]==='C'||code[0]==='D'?code.slice(0,2):code;return CLIMATE_CATALOG.flatMap(x=>x.details).find(x=>x.key===key);}
