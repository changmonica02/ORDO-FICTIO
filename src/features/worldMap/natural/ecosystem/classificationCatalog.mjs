// Terrestrial taxonomy only. Existing aquatic categories are independent.
export const ECOSYSTEM_CATALOG_VERSION=1;
export const ECOSYSTEM_CATALOG=[
  {
    "id": 1,
    "key": "tropical-forest",
    "label": "熱帶森林",
    "details": [
      {
        "id": 1,
        "key": "rainforest",
        "label": "熱帶雨林",
        "majorId": 1
      },
      {
        "id": 2,
        "key": "tropical-seasonal",
        "label": "熱帶季節性森林",
        "majorId": 1
      }
    ]
  },
  {
    "id": 2,
    "key": "subtropical-forest",
    "label": "亞熱帶森林",
    "details": [
      {
        "id": 3,
        "key": "subtropical-evergreen",
        "label": "亞熱帶常綠森林",
        "majorId": 2
      },
      {
        "id": 4,
        "key": "subtropical-seasonal",
        "label": "亞熱帶季節性森林",
        "majorId": 2
      }
    ]
  },
  {
    "id": 3,
    "key": "temperate-forest",
    "label": "溫帶森林",
    "details": [
      {
        "id": 5,
        "key": "temperate-humid",
        "label": "溫帶濕潤森林",
        "majorId": 3
      },
      {
        "id": 6,
        "key": "temperate-seasonal",
        "label": "溫帶季節性森林",
        "majorId": 3
      }
    ]
  },
  {
    "id": 4,
    "key": "boreal-forest",
    "label": "寒帶森林",
    "details": [
      {
        "id": 7,
        "key": "boreal",
        "label": "寒帶森林",
        "majorId": 4
      }
    ]
  },
  {
    "id": 5,
    "key": "woodland",
    "label": "疏林",
    "details": [
      {
        "id": 8,
        "key": "warm-woodland",
        "label": "暖地疏林",
        "majorId": 5
      },
      {
        "id": 9,
        "key": "cool-woodland",
        "label": "溫寒帶疏林",
        "majorId": 5
      }
    ]
  },
  {
    "id": 6,
    "key": "shrubland",
    "label": "灌叢",
    "details": [
      {
        "id": 10,
        "key": "dry-shrub",
        "label": "乾燥灌叢",
        "majorId": 6
      },
      {
        "id": 11,
        "key": "seasonal-shrub",
        "label": "季節性灌叢",
        "majorId": 6
      },
      {
        "id": 12,
        "key": "cold-shrub",
        "label": "寒冷灌叢",
        "majorId": 6
      }
    ]
  },
  {
    "id": 7,
    "key": "grassland",
    "label": "草原",
    "details": [
      {
        "id": 13,
        "key": "savanna",
        "label": "熱帶莽原",
        "majorId": 7
      },
      {
        "id": 14,
        "key": "dry-grassland",
        "label": "溫帶乾燥草原",
        "majorId": 7
      },
      {
        "id": 15,
        "key": "humid-grassland",
        "label": "溫帶濕潤草原",
        "majorId": 7
      },
      {
        "id": 16,
        "key": "alpine-meadow",
        "label": "高山草甸",
        "majorId": 7
      }
    ]
  },
  {
    "id": 8,
    "key": "desert",
    "label": "荒漠",
    "details": [
      {
        "id": 17,
        "key": "hot-desert",
        "label": "熱沙漠",
        "majorId": 8
      },
      {
        "id": 18,
        "key": "cold-desert",
        "label": "寒冷沙漠",
        "majorId": 8
      },
      {
        "id": 19,
        "key": "semi-desert",
        "label": "半荒漠",
        "majorId": 8
      }
    ]
  },
  {
    "id": 9,
    "key": "bare",
    "label": "裸岩與裸地",
    "details": [
      {
        "id": 20,
        "key": "bare-rock",
        "label": "裸露岩石",
        "majorId": 9
      },
      {
        "id": 21,
        "key": "bare-soil",
        "label": "裸露土壤與沉積物",
        "majorId": 9
      }
    ]
  },
  {
    "id": 10,
    "key": "tundra",
    "label": "苔原",
    "details": [
      {
        "id": 22,
        "key": "polar-tundra",
        "label": "極地苔原",
        "majorId": 10
      },
      {
        "id": 23,
        "key": "alpine-tundra",
        "label": "高山苔原",
        "majorId": 10
      }
    ]
  },
  {
    "id": 11,
    "key": "ice",
    "label": "永久冰雪",
    "details": [
      {
        "id": 24,
        "key": "permanent-ice",
        "label": "永久冰雪",
        "majorId": 11
      }
    ]
  },
  {
    "id": 12,
    "key": "wetland",
    "label": "濕地",
    "details": [
      {
        "id": 25,
        "key": "inland-wetland",
        "label": "內陸濕地",
        "majorId": 12
      },
      {
        "id": 26,
        "key": "coastal-wetland",
        "label": "沿海濕地",
        "majorId": 12
      }
    ]
  }
];
