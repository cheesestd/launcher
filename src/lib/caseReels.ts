import type { ReelSoundData } from './caseSound'

export interface ReelSeg {
  name: string
  from: number
  to: number
  loop: boolean
}

export interface CaseReel {
  src: string
  fps: number
  segs: ReelSeg[]
  sound: ReelSoundData
}

export const REEL_CDN = 'https://cdn.cheesestd.xyz/launcher/chest-reels/'

const REELS: Record<string, CaseReel> = {
  "s1/end.7248b63107": {
    "src": "s1/end.7248b63107-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 204,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 204,
        "to": 336,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 336,
        "to": 399,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 399,
        "to": 531,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 531,
        "to": 594,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 594,
        "to": 726,
        "loop": true
      },
      {
        "name": "charge",
        "from": 726,
        "to": 873,
        "loop": false
      },
      {
        "name": "boom",
        "from": 873,
        "to": 1139,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1139,
        "to": 1319,
        "loop": true
      }
    ],
    "sound": {
      "src": "s1/end.7248b63107",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0,
          "off": 5760,
          "len": 195780,
          "gain": 0.67925
        },
        {
          "seg": "intro",
          "t": 0.001,
          "off": 213060,
          "len": 432000,
          "gain": 0.19764,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 656580,
          "len": 137454,
          "gain": 0.86845
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 805554,
          "len": 140688,
          "gain": 0.91605
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 957762,
          "len": 199529,
          "gain": 1.1006
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 1168811,
          "len": 367546,
          "gain": 1.1513
        },
        {
          "seg": "boom",
          "t": 2.324,
          "off": 213060,
          "len": 432000,
          "gain": 0.13835,
          "loop": true
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 2.283,
          "ms": 70
        }
      ]
    }
  },
  "s5/newyear.2b3fa06ee5": {
    "src": "s5/newyear.2b3fa06ee5-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 192,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 192,
        "to": 324,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 324,
        "to": 387,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 387,
        "to": 519,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 519,
        "to": 582,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 582,
        "to": 714,
        "loop": true
      },
      {
        "name": "charge",
        "from": 714,
        "to": 857,
        "loop": false
      },
      {
        "name": "boom",
        "from": 857,
        "to": 1180,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1180,
        "to": 1360,
        "loop": true
      }
    ],
    "sound": {
      "src": "s5/newyear.2b3fa06ee5",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0,
          "off": 5760,
          "len": 164272,
          "gain": 0.27977
        },
        {
          "seg": "intro",
          "t": 0.001,
          "off": 181552,
          "len": 432000,
          "gain": 0.20563,
          "loop": true
        },
        {
          "seg": "intro",
          "t": 0.001,
          "off": 625072,
          "len": 528000,
          "gain": 0.29836,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 1164592,
          "len": 132842,
          "gain": 0.80674
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 1308954,
          "len": 133556,
          "gain": 0.86612
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 1454030,
          "len": 168601,
          "gain": 1.01309
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 1634151,
          "len": 311870,
          "gain": 1.12323
        },
        {
          "seg": "boom",
          "t": 2.07,
          "off": 181552,
          "len": 432000,
          "gain": 0.14394,
          "loop": true
        },
        {
          "seg": "boom",
          "t": 2.27,
          "off": 625072,
          "len": 528000,
          "gain": 0.20512,
          "loop": true,
          "phase": 3
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 2.29,
          "ms": 60
        }
      ]
    }
  },
  "s1/wings.8d29377a97": {
    "src": "s1/wings.8d29377a97-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 192,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 192,
        "to": 324,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 324,
        "to": 387,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 387,
        "to": 519,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 519,
        "to": 582,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 582,
        "to": 714,
        "loop": true
      },
      {
        "name": "charge",
        "from": 714,
        "to": 883,
        "loop": false
      },
      {
        "name": "boom",
        "from": 883,
        "to": 1144,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1144,
        "to": 1324,
        "loop": true
      }
    ],
    "sound": {
      "src": "s1/wings.8d29377a97",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0,
          "off": 5760,
          "len": 195574,
          "gain": 0.48031
        },
        {
          "seg": "intro",
          "t": 0.001,
          "off": 212854,
          "len": 432000,
          "gain": 0.20092,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 656374,
          "len": 133898,
          "gain": 0.9487
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 801792,
          "len": 139161,
          "gain": 1.10453
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 952473,
          "len": 149718,
          "gain": 1.09976
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 1113711,
          "len": 354292,
          "gain": 1.31694
        },
        {
          "seg": "boom",
          "t": 1.95,
          "off": 212854,
          "len": 432000,
          "gain": 0.12055,
          "loop": true
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 2.733,
          "ms": 60
        }
      ]
    }
  },
  "s1/pets.91c467e196": {
    "src": "s1/pets.91c467e196-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 192,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 192,
        "to": 324,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 324,
        "to": 387,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 387,
        "to": 519,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 519,
        "to": 582,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 582,
        "to": 714,
        "loop": true
      },
      {
        "name": "charge",
        "from": 714,
        "to": 832,
        "loop": false
      },
      {
        "name": "boom",
        "from": 832,
        "to": 1157,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1157,
        "to": 1337,
        "loop": true
      }
    ],
    "sound": {
      "src": "s1/pets.91c467e196",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0,
          "off": 5760,
          "len": 137251,
          "gain": 0.36259
        },
        {
          "seg": "intro",
          "t": 0.001,
          "off": 154531,
          "len": 432000,
          "gain": 0.19817,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 598051,
          "len": 133165,
          "gain": 0.57664
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 742736,
          "len": 139435,
          "gain": 0.69083
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 893691,
          "len": 130839,
          "gain": 0.77859
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 1036050,
          "len": 332053,
          "gain": 1.48181
        },
        {
          "seg": "boom",
          "t": 2.267,
          "off": 154531,
          "len": 432000,
          "gain": 0.16214,
          "loop": true
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 1.883,
          "ms": 60
        }
      ]
    }
  },
  "s1/effects.2e0d4c5c37": {
    "src": "s1/effects.2e0d4c5c37-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 195,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 195,
        "to": 327,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 327,
        "to": 390,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 390,
        "to": 522,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 522,
        "to": 585,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 585,
        "to": 717,
        "loop": true
      },
      {
        "name": "charge",
        "from": 717,
        "to": 880,
        "loop": false
      },
      {
        "name": "boom",
        "from": 880,
        "to": 1140,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1140,
        "to": 1320,
        "loop": true
      }
    ],
    "sound": {
      "src": "s1/effects.2e0d4c5c37",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0,
          "off": 5760,
          "len": 202010,
          "gain": 0.67374
        },
        {
          "seg": "intro",
          "t": 0.001,
          "off": 219290,
          "len": 432000,
          "gain": 0.21176,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 662810,
          "len": 186946,
          "gain": 0.8522
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 861276,
          "len": 190218,
          "gain": 0.93758
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 1063014,
          "len": 190874,
          "gain": 1.11851
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 1265408,
          "len": 360784,
          "gain": 1.38198
        },
        {
          "seg": "boom",
          "t": 2.087,
          "off": 219290,
          "len": 432000,
          "gain": 0.15401,
          "loop": true
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 2.654,
          "ms": 40
        }
      ]
    }
  },
  "s1/capes.88cf118d65": {
    "src": "s1/capes.88cf118d65-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 195,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 195,
        "to": 327,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 327,
        "to": 390,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 390,
        "to": 522,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 522,
        "to": 585,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 585,
        "to": 717,
        "loop": true
      },
      {
        "name": "charge",
        "from": 717,
        "to": 883,
        "loop": false
      },
      {
        "name": "boom",
        "from": 883,
        "to": 1173,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1173,
        "to": 1353,
        "loop": true
      }
    ],
    "sound": {
      "src": "s1/capes.88cf118d65",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0,
          "off": 5760,
          "len": 185629,
          "gain": 0.33791
        },
        {
          "seg": "intro",
          "t": 0.001,
          "off": 202909,
          "len": 432000,
          "gain": 0.17925,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 646429,
          "len": 213183,
          "gain": 0.83968
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 871132,
          "len": 214782,
          "gain": 0.99184
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 1097434,
          "len": 223531,
          "gain": 0.99829
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 1332485,
          "len": 314919,
          "gain": 1.33575
        },
        {
          "seg": "boom",
          "t": 1.206,
          "off": 202909,
          "len": 432000,
          "gain": 0.12906,
          "loop": true
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 2.667,
          "ms": 60
        }
      ]
    }
  },
  "s1/shards.9d7289b19d": {
    "src": "s1/shards.9d7289b19d-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 195,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 195,
        "to": 327,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 327,
        "to": 390,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 390,
        "to": 522,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 522,
        "to": 585,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 585,
        "to": 717,
        "loop": true
      },
      {
        "name": "charge",
        "from": 717,
        "to": 866,
        "loop": false
      },
      {
        "name": "boom",
        "from": 866,
        "to": 1118,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1118,
        "to": 1298,
        "loop": true
      }
    ],
    "sound": {
      "src": "s1/shards.9d7289b19d",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0,
          "off": 5760,
          "len": 138446,
          "gain": 0.30293
        },
        {
          "seg": "intro",
          "t": 0.001,
          "off": 155726,
          "len": 432000,
          "gain": 0.19817,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 599246,
          "len": 133172,
          "gain": 0.77358
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 743938,
          "len": 130255,
          "gain": 0.9094
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 885713,
          "len": 130676,
          "gain": 0.95671
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 1027909,
          "len": 271482,
          "gain": 1.20844
        },
        {
          "seg": "boom",
          "t": 2.236,
          "off": 155726,
          "len": 432000,
          "gain": 0.1225,
          "loop": true
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 2.383,
          "ms": 50
        }
      ]
    }
  },
  "s1/starter.cdc6856546": {
    "src": "s1/starter.cdc6856546-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 192,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 192,
        "to": 324,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 324,
        "to": 387,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 387,
        "to": 519,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 519,
        "to": 582,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 582,
        "to": 714,
        "loop": true
      },
      {
        "name": "charge",
        "from": 714,
        "to": 826,
        "loop": false
      },
      {
        "name": "boom",
        "from": 826,
        "to": 1139,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1139,
        "to": 1319,
        "loop": true
      }
    ],
    "sound": {
      "src": "s1/starter.cdc6856546",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0.001,
          "off": 5760,
          "len": 384000,
          "gain": 0.20798,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 401280,
          "len": 126755,
          "gain": 0.76535
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 539555,
          "len": 126992,
          "gain": 0.82475
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 678067,
          "len": 130356,
          "gain": 0.95206
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 819943,
          "len": 267244,
          "gain": 1.14884
        },
        {
          "seg": "boom",
          "t": 2.056,
          "off": 1098707,
          "len": 288000,
          "gain": 0.16649,
          "loop": true
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 1.783,
          "ms": 60
        }
      ]
    }
  },
  "s1/emotes.a5487b50f1": {
    "src": "s1/emotes.a5487b50f1-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 195,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 195,
        "to": 327,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 327,
        "to": 390,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 390,
        "to": 522,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 522,
        "to": 585,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 585,
        "to": 717,
        "loop": true
      },
      {
        "name": "charge",
        "from": 717,
        "to": 841,
        "loop": false
      },
      {
        "name": "boom",
        "from": 841,
        "to": 1150,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1150,
        "to": 1330,
        "loop": true
      }
    ],
    "sound": {
      "src": "s1/emotes.a5487b50f1",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0.001,
          "off": 5760,
          "len": 211200,
          "gain": 0.24592,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 228480,
          "len": 130770,
          "gain": 0.81498
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 370770,
          "len": 133889,
          "gain": 0.88621
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 516179,
          "len": 131117,
          "gain": 1.03888
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 658816,
          "len": 282548,
          "gain": 1.14033
        },
        {
          "seg": "boom",
          "t": 0.483,
          "off": 952884,
          "len": 192000,
          "gain": 0.68985,
          "loop": true,
          "phase": 0.181
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 1.983,
          "ms": 60
        }
      ]
    }
  },
  "s1/hats.4c17489809": {
    "src": "s1/hats.4c17489809-s.mp4",
    "fps": 60,
    "segs": [
      {
        "name": "intro",
        "from": 0,
        "to": 195,
        "loop": false
      },
      {
        "name": "wait0",
        "from": 195,
        "to": 327,
        "loop": true
      },
      {
        "name": "hit1",
        "from": 327,
        "to": 390,
        "loop": false
      },
      {
        "name": "wait1",
        "from": 390,
        "to": 522,
        "loop": true
      },
      {
        "name": "hit2",
        "from": 522,
        "to": 585,
        "loop": false
      },
      {
        "name": "wait2",
        "from": 585,
        "to": 717,
        "loop": true
      },
      {
        "name": "charge",
        "from": 717,
        "to": 835,
        "loop": false
      },
      {
        "name": "boom",
        "from": 835,
        "to": 1163,
        "loop": false
      },
      {
        "name": "rest",
        "from": 1163,
        "to": 1343,
        "loop": true
      }
    ],
    "sound": {
      "src": "s1/hats.4c17489809",
      "rate": 48000,
      "parts": [
        {
          "seg": "intro",
          "t": 0.001,
          "off": 5760,
          "len": 307200,
          "gain": 0.21336,
          "loop": true
        },
        {
          "seg": "hit1",
          "t": 0,
          "off": 324480,
          "len": 126590,
          "gain": 0.7787
        },
        {
          "seg": "hit2",
          "t": 0,
          "off": 462590,
          "len": 126600,
          "gain": 0.98287
        },
        {
          "seg": "charge",
          "t": 0,
          "off": 600710,
          "len": 127430,
          "gain": 1.00023
        },
        {
          "seg": "boom",
          "t": 0,
          "off": 739660,
          "len": 279244,
          "gain": 1.19351
        },
        {
          "seg": "boom",
          "t": 2.456,
          "off": 5760,
          "len": 307200,
          "gain": 0.17457,
          "loop": true
        }
      ],
      "quiet": [
        {
          "seg": "charge",
          "t": 1.883,
          "ms": 60
        }
      ]
    }
  }
}

const CASE_REEL: Record<string, string> = {
  "newyear": "s5/newyear.2b3fa06ee5",
  "emotes": "s1/emotes.a5487b50f1",
  "wings": "s1/wings.8d29377a97",
  "starter": "s1/starter.cdc6856546",
  "pets": "s1/pets.91c467e196",
  "mythic": "s1/end.7248b63107",
  "capes": "s1/capes.88cf118d65",
  "effects": "s1/effects.2e0d4c5c37",
  "hats": "s1/hats.4c17489809",
  "shards": "s1/shards.9d7289b19d",
  "shards_small": "s1/starter.cdc6856546"
}

export function reelFor(caseId: string): CaseReel | null {
  const key = CASE_REEL[caseId]
  return key ? REELS[key] ?? null : null
}

export function reelUrl(reel: CaseReel): string {
  return REEL_CDN + reel.src
}
