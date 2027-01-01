// Data cadangan lokal resmi (Kepmendagri No 300.2.2-2138 Tahun 2025, diekstrak dari src/db/data/kalimantan-regions.json)
// Digunakan otomatis oleh LocationPicker hanya saat API /api/locations/* gagal atau sedang tidak dapat dijangkau.
import { cleanRegionName, INDONESIA_PROVINCES, type AdminRegionOption } from './locationUtils.ts';

export const FALLBACK_REGENCIES: AdminRegionOption[] = [
  {
    "id": "61.01",
    "provinceId": "61",
    "name": "Kabupaten Sambas",
    "type": "kabupaten",
    "capital": "Sambas",
    "latitude": 1.3610923732904279,
    "longitude": 109.3285001118564
  },
  {
    "id": "61.02",
    "provinceId": "61",
    "name": "Kabupaten Mempawah",
    "type": "kabupaten",
    "capital": "Mempawah",
    "latitude": 0.3507375156189089,
    "longitude": 108.96247645418383
  },
  {
    "id": "61.03",
    "provinceId": "61",
    "name": "Kabupaten Sanggau",
    "type": "kabupaten",
    "capital": "Sanggau",
    "latitude": 0.12348442018479931,
    "longitude": 110.59604636952717
  },
  {
    "id": "61.04",
    "provinceId": "61",
    "name": "Kabupaten Ketapang",
    "type": "kabupaten",
    "capital": "Ketapang",
    "latitude": -1.8442282167132769,
    "longitude": 109.97893875233444
  },
  {
    "id": "61.05",
    "provinceId": "61",
    "name": "Kabupaten Sintang",
    "type": "kabupaten",
    "capital": "Sintang",
    "latitude": 0.0786531223680243,
    "longitude": 111.49548392534787
  },
  {
    "id": "61.06",
    "provinceId": "61",
    "name": "Kabupaten Kapuas Hulu",
    "type": "kabupaten",
    "capital": "Putussibau",
    "latitude": 0.8792574508162577,
    "longitude": 112.92539148302002
  },
  {
    "id": "61.07",
    "provinceId": "61",
    "name": "Kabupaten Bengkayang",
    "type": "kabupaten",
    "capital": "Bengkayang",
    "latitude": 0.8691040170174341,
    "longitude": 109.49749129836343
  },
  {
    "id": "61.08",
    "provinceId": "61",
    "name": "Kabupaten Landak",
    "type": "kabupaten",
    "capital": "Ngabang",
    "latitude": 0.37478897210209017,
    "longitude": 109.9382701253479
  },
  {
    "id": "61.09",
    "provinceId": "61",
    "name": "Kabupaten Sekadau",
    "type": "kabupaten",
    "capital": "Sekadau",
    "latitude": 0.007190078560764424,
    "longitude": 110.95471874069129
  },
  {
    "id": "61.10",
    "provinceId": "61",
    "name": "Kabupaten Melawi",
    "type": "kabupaten",
    "capital": "Nanga Pinoh",
    "latitude": -0.3769284988267002,
    "longitude": 111.7643663695273
  },
  {
    "id": "61.11",
    "provinceId": "61",
    "name": "Kabupaten Kayong Utara",
    "type": "kabupaten",
    "capital": "Sukadana",
    "latitude": -1.253324768640413,
    "longitude": 109.95437986952808
  },
  {
    "id": "61.12",
    "provinceId": "61",
    "name": "Kabupaten Kubu Raya",
    "type": "kabupaten",
    "capital": "Sungai Raya",
    "latitude": -0.12685886609816646,
    "longitude": 109.40395645418373
  },
  {
    "id": "61.71",
    "provinceId": "61",
    "name": "Kota Pontianak",
    "type": "kota",
    "capital": "Pontianak",
    "latitude": -0.022086396871511572,
    "longitude": 109.3381039118554
  },
  {
    "id": "61.72",
    "provinceId": "61",
    "name": "Kota Singkawang",
    "type": "kota",
    "capital": "Singkawang",
    "latitude": 0.904786196799786,
    "longitude": 108.97740501185594
  },
  {
    "id": "62.01",
    "provinceId": "62",
    "name": "Kabupaten Kotawaringin Barat",
    "type": "kabupaten",
    "capital": "Pangkalan Bun",
    "latitude": -2.6922174879548355,
    "longitude": 111.63434121272037
  },
  {
    "id": "62.02",
    "provinceId": "62",
    "name": "Kabupaten Kotawaringin Timur",
    "type": "kabupaten",
    "capital": "Sampit",
    "latitude": -2.537536373508974,
    "longitude": 112.94101118060833
  },
  {
    "id": "62.03",
    "provinceId": "62",
    "name": "Kabupaten Kapuas",
    "type": "kabupaten",
    "capital": "Kuala Kapuas",
    "latitude": -2.9644660187868714,
    "longitude": 114.4161336148058
  },
  {
    "id": "62.04",
    "provinceId": "62",
    "name": "Kabupaten Barito Selatan",
    "type": "kabupaten",
    "capital": "Buntok",
    "latitude": -1.718998796838818,
    "longitude": 114.84513147281662
  },
  {
    "id": "62.05",
    "provinceId": "62",
    "name": "Kabupaten Barito Utara",
    "type": "kabupaten",
    "capital": "Muara Teweh",
    "latitude": -0.9520746870429637,
    "longitude": 114.89845405524693
  },
  {
    "id": "62.06",
    "provinceId": "62",
    "name": "Kabupaten Katingan",
    "type": "kabupaten",
    "capital": "\tKasongan",
    "latitude": -1.8807186625388674,
    "longitude": 113.39917637503677
  },
  {
    "id": "62.07",
    "provinceId": "62",
    "name": "Kabupaten Seruyan",
    "type": "kabupaten",
    "capital": "Kuala Pembuang",
    "latitude": -3.4138432398482084,
    "longitude": 112.54170361471685
  },
  {
    "id": "62.08",
    "provinceId": "62",
    "name": "Kabupaten Sukamara",
    "type": "kabupaten",
    "capital": "Sukamara",
    "latitude": -2.7605344039108397,
    "longitude": 111.17662961478362
  },
  {
    "id": "62.09",
    "provinceId": "62",
    "name": "Kabupaten Lamandau",
    "type": "kabupaten",
    "capital": "Nanga Bulik",
    "latitude": -2.1848222337113796,
    "longitude": 111.42761967058787
  },
  {
    "id": "62.10",
    "provinceId": "62",
    "name": "Kabupaten Gunung Mas",
    "type": "kabupaten",
    "capital": "Kuala Kurun",
    "latitude": -1.1272585021152817,
    "longitude": 113.8438717306911
  },
  {
    "id": "62.11",
    "provinceId": "62",
    "name": "Kabupaten Pulang Pisau",
    "type": "kabupaten",
    "capital": "Pulang Pisau",
    "latitude": -2.7164345343156215,
    "longitude": 114.30473004401904
  },
  {
    "id": "62.12",
    "provinceId": "62",
    "name": "Kabupaten Murung Raya",
    "type": "kabupaten",
    "capital": "Puruk Cahu",
    "latitude": -0.6402071749256474,
    "longitude": 114.56874629288852
  },
  {
    "id": "62.13",
    "provinceId": "62",
    "name": "Kabupaten Barito Timur",
    "type": "kabupaten",
    "capital": "Tamiang Layang",
    "latitude": -2.115344993770098,
    "longitude": 115.16920098606302
  },
  {
    "id": "62.71",
    "provinceId": "62",
    "name": "Kota Palangkaraya",
    "type": "kota",
    "capital": "Palangka Raya",
    "latitude": -2.173996226380074,
    "longitude": 113.8802702994111
  },
  {
    "id": "63.01",
    "provinceId": "63",
    "name": "Kabupaten Tanah Laut",
    "type": "kabupaten",
    "capital": "Pelaihari",
    "latitude": -3.799466847049419,
    "longitude": 114.78255114131447
  },
  {
    "id": "63.02",
    "provinceId": "63",
    "name": "Kabupaten Kotabaru",
    "type": "kabupaten",
    "capital": "Kotabaru",
    "latitude": -3.2362388666435793,
    "longitude": 116.22797534143119
  },
  {
    "id": "63.03",
    "provinceId": "63",
    "name": "Kabupaten Banjar",
    "type": "kabupaten",
    "capital": "Martapura",
    "latitude": -3.408734828681626,
    "longitude": 114.84815554140891
  },
  {
    "id": "63.04",
    "provinceId": "63",
    "name": "Kabupaten Barito Kuala",
    "type": "kabupaten",
    "capital": "Marabahan",
    "latitude": -2.9783388223443703,
    "longitude": 114.76579532814996
  },
  {
    "id": "63.05",
    "provinceId": "63",
    "name": "Kabupaten Tapin",
    "type": "kabupaten",
    "capital": "Rantau",
    "latitude": -2.932105977155375,
    "longitude": 115.16329842419783
  },
  {
    "id": "63.06",
    "provinceId": "63",
    "name": "Kabupaten Hulu Sungai Selatan",
    "type": "kabupaten",
    "capital": "Kandangan",
    "latitude": -2.786510324118423,
    "longitude": 115.26594525712335
  },
  {
    "id": "63.07",
    "provinceId": "63",
    "name": "Kabupaten Hulu Sungai Tengah",
    "type": "kabupaten",
    "capital": "Barabai",
    "latitude": -2.584768110610726,
    "longitude": 115.38453172508864
  },
  {
    "id": "63.08",
    "provinceId": "63",
    "name": "Kabupaten Hulu Sungai Utara",
    "type": "kabupaten",
    "capital": "Amuntai",
    "latitude": -2.4188734176622435,
    "longitude": 115.254335243741
  },
  {
    "id": "63.09",
    "provinceId": "63",
    "name": "Kabupaten Tabalong",
    "type": "kabupaten",
    "capital": "Tanjung",
    "latitude": -2.1643540668202728,
    "longitude": 115.38235677273519
  },
  {
    "id": "63.10",
    "provinceId": "63",
    "name": "Kabupaten Tanah Bumbu",
    "type": "kabupaten",
    "capital": "Batulicin",
    "latitude": -3.4832399331677077,
    "longitude": 115.94681434136322
  },
  {
    "id": "63.11",
    "provinceId": "63",
    "name": "Kabupaten Balangan",
    "type": "kabupaten",
    "capital": "Paringin",
    "latitude": -2.36356752319171,
    "longitude": 115.47108222829301
  },
  {
    "id": "63.71",
    "provinceId": "63",
    "name": "Kota Banjarmasin",
    "type": "kota",
    "capital": "Banjarmasin",
    "latitude": -3.327490958483104,
    "longitude": 114.58899911265445
  },
  {
    "id": "63.72",
    "provinceId": "63",
    "name": "Kota Banjarbaru",
    "type": "kota",
    "capital": "Banjarbaru",
    "latitude": -3.438617247106197,
    "longitude": 114.83106062806887
  },
  {
    "id": "64.01",
    "provinceId": "64",
    "name": "Kabupaten Paser",
    "type": "kabupaten",
    "capital": "Tana Paser",
    "latitude": -1.9104348021556423,
    "longitude": 116.19132949946525
  },
  {
    "id": "64.02",
    "provinceId": "64",
    "name": "Kabupaten Kutai Kartanegara",
    "type": "kabupaten",
    "capital": "Tenggarong",
    "latitude": -0.4427799289927499,
    "longitude": 116.99867075751636
  },
  {
    "id": "64.03",
    "provinceId": "64",
    "name": "Kabupaten Berau",
    "type": "kabupaten",
    "capital": "Tanjung Redeb",
    "latitude": 2.1500322293440193,
    "longitude": 117.50760061575453
  },
  {
    "id": "64.07",
    "provinceId": "64",
    "name": "Kabupaten Kutai Barat",
    "type": "kabupaten",
    "capital": "Sendawar",
    "latitude": -0.2365477692797606,
    "longitude": 115.69643256908253
  },
  {
    "id": "64.08",
    "provinceId": "64",
    "name": "Kabupaten Kutai Timur",
    "type": "kabupaten",
    "capital": "Sangatta",
    "latitude": 0.5256821109783744,
    "longitude": 117.60821781465334
  },
  {
    "id": "64.09",
    "provinceId": "64",
    "name": "Kabupaten Penajam Paser Utara",
    "type": "kabupaten",
    "capital": "Penajam",
    "latitude": -1.308203498951236,
    "longitude": 116.72690384014312
  },
  {
    "id": "64.11",
    "provinceId": "64",
    "name": "Kabupaten Mahakam Ulu",
    "type": "kabupaten",
    "capital": "Ujoh Bilang",
    "latitude": 0.5056814783065791,
    "longitude": 115.27080682675607
  },
  {
    "id": "64.71",
    "provinceId": "64",
    "name": "Kota Balikpapan",
    "type": "kota",
    "capital": "Balikpapan",
    "latitude": -1.276337448127985,
    "longitude": 116.82776028626806
  },
  {
    "id": "64.72",
    "provinceId": "64",
    "name": "Kota Samarinda",
    "type": "kota",
    "capital": "Samarinda",
    "latitude": -0.491364825551253,
    "longitude": 117.14598009498553
  },
  {
    "id": "64.74",
    "provinceId": "64",
    "name": "Kota Bontang",
    "type": "kota",
    "capital": "Bontang",
    "latitude": 0.06954899217650308,
    "longitude": 117.44419874425222
  },
  {
    "id": "65.01",
    "provinceId": "65",
    "name": "Kabupaten Bulungan",
    "type": "kabupaten",
    "capital": "Tanjung Selor",
    "latitude": 2.840859024940894,
    "longitude": 117.3980777424597
  },
  {
    "id": "65.02",
    "provinceId": "65",
    "name": "Kabupaten Malinau",
    "type": "kabupaten",
    "capital": "Malinau",
    "latitude": 3.5519331947811477,
    "longitude": 116.62208456556772
  },
  {
    "id": "65.03",
    "provinceId": "65",
    "name": "Kabupaten Nunukan",
    "type": "kabupaten",
    "capital": "Nunukan",
    "latitude": 4.077076241826642,
    "longitude": 117.71891117176128
  },
  {
    "id": "65.04",
    "provinceId": "65",
    "name": "Kabupaten Tana Tidung",
    "type": "kabupaten",
    "capital": "Tideng Pale",
    "latitude": 3.6022672070166344,
    "longitude": 116.90275124391299
  },
  {
    "id": "65.71",
    "provinceId": "65",
    "name": "Kota Tarakan",
    "type": "kota",
    "capital": "Tarakan",
    "latitude": 3.313742611777654,
    "longitude": 117.60485527164477
  }
];

export const FALLBACK_DISTRICTS: AdminRegionOption[] = [
  {
    "id": "64.01.01",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Batu Sopang"
  },
  {
    "id": "64.01.02",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Tanjung Harapan"
  },
  {
    "id": "64.01.03",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Paser Belengkong"
  },
  {
    "id": "64.01.04",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Tanah Grogot"
  },
  {
    "id": "64.01.05",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Kuaro"
  },
  {
    "id": "64.01.06",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Long Ikis"
  },
  {
    "id": "64.01.07",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Muara Komam"
  },
  {
    "id": "64.01.08",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Long Kali"
  },
  {
    "id": "64.01.09",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Batu Engau"
  },
  {
    "id": "64.01.10",
    "regencyId": "64.01",
    "provinceId": "64",
    "name": "Muara Samu"
  },
  {
    "id": "64.02.01",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Muara Muntai"
  },
  {
    "id": "64.02.02",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Loa Kulu"
  },
  {
    "id": "64.02.03",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Loa Janan"
  },
  {
    "id": "64.02.04",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Anggana"
  },
  {
    "id": "64.02.05",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Muara Badak"
  },
  {
    "id": "64.02.06",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Tenggarong"
  },
  {
    "id": "64.02.07",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Sebulu"
  },
  {
    "id": "64.02.08",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Kota Bangun"
  },
  {
    "id": "64.02.09",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Kenohan"
  },
  {
    "id": "64.02.10",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Kembang Janggut"
  },
  {
    "id": "64.02.11",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Muara Kaman"
  },
  {
    "id": "64.02.12",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Tabang"
  },
  {
    "id": "64.02.13",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Samboja"
  },
  {
    "id": "64.02.14",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Muara Jawa"
  },
  {
    "id": "64.02.15",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Sanga Sanga"
  },
  {
    "id": "64.02.16",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Tenggarong Seberang"
  },
  {
    "id": "64.02.17",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Marang Kayu"
  },
  {
    "id": "64.02.18",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Muara Wis"
  },
  {
    "id": "64.02.19",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Kota Bangun Darat"
  },
  {
    "id": "64.02.20",
    "regencyId": "64.02",
    "provinceId": "64",
    "name": "Samboja Barat"
  },
  {
    "id": "64.03.01",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Kelay"
  },
  {
    "id": "64.03.02",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Talisayan"
  },
  {
    "id": "64.03.03",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Sambaliung"
  },
  {
    "id": "64.03.04",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Segah"
  },
  {
    "id": "64.03.05",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Tanjung Redeb"
  },
  {
    "id": "64.03.06",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Gunung Tabur"
  },
  {
    "id": "64.03.07",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Pulau Derawan"
  },
  {
    "id": "64.03.08",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Biduk-Biduk"
  },
  {
    "id": "64.03.09",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Teluk Bayur"
  },
  {
    "id": "64.03.10",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Tabalar"
  },
  {
    "id": "64.03.11",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Maratua"
  },
  {
    "id": "64.03.12",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Batu Putih"
  },
  {
    "id": "64.03.13",
    "regencyId": "64.03",
    "provinceId": "64",
    "name": "Biatan"
  },
  {
    "id": "64.07.05",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Long Iram"
  },
  {
    "id": "64.07.06",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Melak"
  },
  {
    "id": "64.07.07",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Barong Tongkok"
  },
  {
    "id": "64.07.08",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Damai"
  },
  {
    "id": "64.07.09",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Muara Lawa"
  },
  {
    "id": "64.07.10",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Muara Pahu"
  },
  {
    "id": "64.07.11",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Jempang"
  },
  {
    "id": "64.07.12",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Bongan"
  },
  {
    "id": "64.07.13",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Penyinggahan"
  },
  {
    "id": "64.07.14",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Bentian Besar"
  },
  {
    "id": "64.07.15",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Linggang Bigung"
  },
  {
    "id": "64.07.16",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Nyuatan"
  },
  {
    "id": "64.07.17",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Siluq Ngurai"
  },
  {
    "id": "64.07.18",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Mook Manaar Bulatn"
  },
  {
    "id": "64.07.19",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Tering"
  },
  {
    "id": "64.07.20",
    "regencyId": "64.07",
    "provinceId": "64",
    "name": "Sekolaq Darat"
  },
  {
    "id": "64.08.01",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Muara Ancalong"
  },
  {
    "id": "64.08.02",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Muara Wahau"
  },
  {
    "id": "64.08.03",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Muara Bengkal"
  },
  {
    "id": "64.08.04",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Sangatta Utara"
  },
  {
    "id": "64.08.05",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Sangkulirang"
  },
  {
    "id": "64.08.06",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Busang"
  },
  {
    "id": "64.08.07",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Telen"
  },
  {
    "id": "64.08.08",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Kombeng"
  },
  {
    "id": "64.08.09",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Bengalon"
  },
  {
    "id": "64.08.10",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Kaliorang"
  },
  {
    "id": "64.08.11",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Sandaran"
  },
  {
    "id": "64.08.12",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Sangatta Selatan"
  },
  {
    "id": "64.08.13",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Teluk Pandan"
  },
  {
    "id": "64.08.14",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Rantau Pulung"
  },
  {
    "id": "64.08.15",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Kaubun"
  },
  {
    "id": "64.08.16",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Karangan"
  },
  {
    "id": "64.08.17",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Batu Ampar"
  },
  {
    "id": "64.08.18",
    "regencyId": "64.08",
    "provinceId": "64",
    "name": "Long Mesangat"
  },
  {
    "id": "64.09.01",
    "regencyId": "64.09",
    "provinceId": "64",
    "name": "Penajam"
  },
  {
    "id": "64.09.02",
    "regencyId": "64.09",
    "provinceId": "64",
    "name": "Waru"
  },
  {
    "id": "64.09.03",
    "regencyId": "64.09",
    "provinceId": "64",
    "name": "Babulu"
  },
  {
    "id": "64.09.04",
    "regencyId": "64.09",
    "provinceId": "64",
    "name": "Sepaku"
  },
  {
    "id": "64.11.01",
    "regencyId": "64.11",
    "provinceId": "64",
    "name": "Long Bagun"
  },
  {
    "id": "64.11.02",
    "regencyId": "64.11",
    "provinceId": "64",
    "name": "Long Hubung"
  },
  {
    "id": "64.11.03",
    "regencyId": "64.11",
    "provinceId": "64",
    "name": "Laham"
  },
  {
    "id": "64.11.04",
    "regencyId": "64.11",
    "provinceId": "64",
    "name": "Long Apari"
  },
  {
    "id": "64.11.05",
    "regencyId": "64.11",
    "provinceId": "64",
    "name": "Long Pahangai"
  },
  {
    "id": "64.71.01",
    "regencyId": "64.71",
    "provinceId": "64",
    "name": "Balikpapan Timur"
  },
  {
    "id": "64.71.02",
    "regencyId": "64.71",
    "provinceId": "64",
    "name": "Balikpapan Barat"
  },
  {
    "id": "64.71.03",
    "regencyId": "64.71",
    "provinceId": "64",
    "name": "Balikpapan Utara"
  },
  {
    "id": "64.71.04",
    "regencyId": "64.71",
    "provinceId": "64",
    "name": "Balikpapan Tengah"
  },
  {
    "id": "64.71.05",
    "regencyId": "64.71",
    "provinceId": "64",
    "name": "Balikpapan Selatan"
  },
  {
    "id": "64.71.06",
    "regencyId": "64.71",
    "provinceId": "64",
    "name": "Balikpapan Kota"
  },
  {
    "id": "64.72.01",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Palaran"
  },
  {
    "id": "64.72.02",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Samarinda Seberang"
  },
  {
    "id": "64.72.03",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Samarinda Ulu"
  },
  {
    "id": "64.72.04",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Samarinda Ilir"
  },
  {
    "id": "64.72.05",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Samarinda Utara"
  },
  {
    "id": "64.72.06",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Sungai Kunjang"
  },
  {
    "id": "64.72.07",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Sambutan"
  },
  {
    "id": "64.72.08",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Sungai Pinang"
  },
  {
    "id": "64.72.09",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Samarinda Kota"
  },
  {
    "id": "64.72.10",
    "regencyId": "64.72",
    "provinceId": "64",
    "name": "Loa Janan Ilir"
  },
  {
    "id": "64.74.01",
    "regencyId": "64.74",
    "provinceId": "64",
    "name": "Bontang Utara"
  },
  {
    "id": "64.74.02",
    "regencyId": "64.74",
    "provinceId": "64",
    "name": "Bontang Selatan"
  },
  {
    "id": "64.74.03",
    "regencyId": "64.74",
    "provinceId": "64",
    "name": "Bontang Barat"
  }
];

export function getFallbackRegencies(provinceId: string): AdminRegionOption[] {
  const pid = String(provinceId || '').trim();
  if (!pid) return [];
  return FALLBACK_REGENCIES.filter((r) => r.provinceId === pid);
}

export function getFallbackDistricts(regencyId: string): AdminRegionOption[] {
  const rid = String(regencyId || '').trim();
  if (!rid) return [];
  return FALLBACK_DISTRICTS.filter((d) => d.regencyId === rid);
}

export interface FallbackSearchHit {
  id: string;
  name: string;
  level: 'province' | 'regency' | 'district' | 'village';
  provinceId: string;
  provinceName: string;
  regencyId?: string;
  regencyName?: string;
  districtId?: string;
  districtName?: string;
  fullLabel: string;
}

export function searchFallbackRegions(query: string, limit = 12): FallbackSearchHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const provMap = new Map(INDONESIA_PROVINCES.map((p) => [p.id, cleanRegionName(p.name)]));
  const regMap = new Map(FALLBACK_REGENCIES.map((r) => [r.id, cleanRegionName(r.name)]));
  const hits: FallbackSearchHit[] = [];

  for (const p of INDONESIA_PROVINCES) {
    if (p.name.toLowerCase().includes(q) || p.capital.toLowerCase().includes(q)) {
      hits.push({
        id: p.id,
        name: cleanRegionName(p.name),
        level: 'province',
        provinceId: p.id,
        provinceName: cleanRegionName(p.name),
        fullLabel: cleanRegionName(p.name),
      });
    }
  }
  for (const r of FALLBACK_REGENCIES) {
    const rName = cleanRegionName(r.name);
    if (rName.toLowerCase().includes(q) || (r.capital || '').toLowerCase().includes(q)) {
      const pName = provMap.get(r.provinceId || '') || '';
      hits.push({
        id: r.id,
        name: rName,
        level: 'regency',
        provinceId: r.provinceId || '',
        provinceName: pName,
        regencyId: r.id,
        regencyName: rName,
        fullLabel: pName ? `${rName}, ${pName}` : rName,
      });
    }
  }
  for (const dist of FALLBACK_DISTRICTS) {
    const dName = cleanRegionName(dist.name);
    if (dName.toLowerCase().includes(q)) {
      const pName = provMap.get(dist.provinceId || '') || '';
      const rName = regMap.get(dist.regencyId || '') || '';
      hits.push({
        id: dist.id,
        name: dName,
        level: 'district',
        provinceId: dist.provinceId || '',
        provinceName: pName,
        regencyId: dist.regencyId,
        regencyName: rName,
        districtId: dist.id,
        districtName: dName,
        fullLabel: [dName, rName, pName].filter(Boolean).join(', '),
      });
    }
  }

  return hits.slice(0, limit);
}
