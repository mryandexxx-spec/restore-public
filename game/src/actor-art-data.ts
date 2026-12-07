// Measured native PNG crops and anchors. Source pixels are unchanged.
// Feet/grips use the original source cell; Frame.setTrim restores that coordinate space.
export const actorFiles = [
  {
    "id": "guardian",
    "key": "actor-guardian",
    "file": "actors/guardian.webp",
    "width": 1254,
    "height": 1254,
    "usage": "sprite"
  },
  {
    "id": "guardian-variant",
    "key": "actor-guardian-variant",
    "file": "actors/guardian-variant.webp",
    "width": 1254,
    "height": 1254,
    "usage": "sprite"
  },
  {
    "id": "shadow-guardian",
    "key": "actor-shadow-guardian",
    "file": "actors/shadow-guardian.webp",
    "width": 1254,
    "height": 1254,
    "usage": "sprite"
  },
  {
    "id": "equipment",
    "key": "actor-equipment",
    "file": "actors/equipment.webp",
    "width": 1254,
    "height": 1254,
    "usage": "sprite"
  },
  {
    "id": "guardian-portrait",
    "key": "actor-guardian-portrait",
    "file": "actors/guardian-portrait.webp",
    "width": 1254,
    "height": 1254,
    "usage": "portrait"
  }
] as const;

// Original idle pixels, sampled as overlapping thighs and boots. The hidden hip
// pivots sit beneath the tunic, above the visible crops. Knees articulate without
// stretching either segment; these rectangles never rewrite the source PNG.
export const walkDefinitions = {
  guardian: {
    torsoBottom: 308,
    near: { upper: { x: 124, y: 286, width: 90, height: 52 }, lower: { x: 124, y: 316, width: 90, height: 88 }, hip: { x: 173, y: 245 }, knee: { x: 160, y: 326 }, sole: { x: 151, y: 399 } },
    far: { upper: { x: 218, y: 286, width: 88, height: 48 }, lower: { x: 218, y: 310, width: 88, height: 84 }, hip: { x: 245, y: 245 }, knee: { x: 249, y: 320 }, sole: { x: 270, y: 378 } }
  },
  'guardian-variant': {
    torsoBottom: 312,
    near: { upper: { x: 122, y: 292, width: 92, height: 48 }, lower: { x: 122, y: 317, width: 92, height: 89 }, hip: { x: 173, y: 248 }, knee: { x: 160, y: 327 }, sole: { x: 151, y: 401 } },
    far: { upper: { x: 218, y: 292, width: 88, height: 44 }, lower: { x: 218, y: 311, width: 88, height: 83 }, hip: { x: 247, y: 248 }, knee: { x: 250, y: 321 }, sole: { x: 271, y: 381 } }
  }
} as const;

export const bodyDefinitions = {
  "guardian": {
    "id": "guardian",
    "texture": "actor-guardian",
    "scale": 0.30423280423280424,
    "frames": {
      "idle": {
        "rect": {
          "x": 108,
          "y": 22,
          "width": 204,
          "height": 382
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 108,
          "y": 22,
          "width": 204,
          "height": 382
        },
        "foot": {
          "x": 214,
          "y": 391
        },
        "hand": {
          "x": 176,
          "y": 218
        },
        "handRect": {
          "x": 156,
          "y": 198,
          "width": 40,
          "height": 40
        }
      },
      "walk-a": {
        "rect": {
          "x": 493,
          "y": 21,
          "width": 256,
          "height": 385
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 75,
          "y": 21,
          "width": 256,
          "height": 385
        },
        "foot": {
          "x": 204,
          "y": 387
        },
        "hand": {
          "x": 102,
          "y": 234
        },
        "handRect": {
          "x": 500,
          "y": 214,
          "width": 40,
          "height": 40
        }
      },
      "walk-b": {
        "rect": {
          "x": 938,
          "y": 25,
          "width": 233,
          "height": 377
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 102,
          "y": 25,
          "width": 233,
          "height": 377
        },
        "foot": {
          "x": 203,
          "y": 380
        },
        "hand": {
          "x": 220,
          "y": 213
        },
        "handRect": {
          "x": 1036,
          "y": 193,
          "width": 40,
          "height": 40
        }
      },
      "windup": {
        "rect": {
          "x": 73,
          "y": 441,
          "width": 303,
          "height": 378
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 73,
          "y": 23,
          "width": 303,
          "height": 378
        },
        "foot": {
          "x": 208,
          "y": 387
        },
        "hand": {
          "x": 111,
          "y": 75
        },
        "handRect": {
          "x": 91,
          "y": 473,
          "width": 40,
          "height": 40
        }
      },
      "strike": {
        "rect": {
          "x": 486,
          "y": 449,
          "width": 268,
          "height": 371
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 68,
          "y": 31,
          "width": 268,
          "height": 371
        },
        "foot": {
          "x": 201,
          "y": 388
        },
        "hand": {
          "x": 290,
          "y": 145
        },
        "handRect": {
          "x": 688,
          "y": 543,
          "width": 40,
          "height": 40
        }
      },
      "cast": {
        "rect": {
          "x": 917,
          "y": 441,
          "width": 287,
          "height": 380
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 81,
          "y": 23,
          "width": 287,
          "height": 380
        },
        "foot": {
          "x": 205,
          "y": 391
        },
        "hand": {
          "x": 174,
          "y": 213
        },
        "handRect": {
          "x": 990,
          "y": 611,
          "width": 40,
          "height": 40
        }
      },
      "dodge": {
        "rect": {
          "x": 49,
          "y": 901,
          "width": 320,
          "height": 332
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 49,
          "y": 65,
          "width": 320,
          "height": 332
        },
        "foot": {
          "x": 164,
          "y": 369
        },
        "hand": {
          "x": 181,
          "y": 209
        },
        "handRect": {
          "x": 161,
          "y": 1025,
          "width": 40,
          "height": 40
        }
      },
      "recoil": {
        "rect": {
          "x": 464,
          "y": 858,
          "width": 266,
          "height": 373
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 46,
          "y": 22,
          "width": 266,
          "height": 373
        },
        "foot": {
          "x": 194,
          "y": 379
        },
        "hand": {
          "x": 143,
          "y": 172
        },
        "handRect": {
          "x": 541,
          "y": 988,
          "width": 40,
          "height": 40
        }
      },
      "defeated": {
        "rect": {
          "x": 838,
          "y": 1026,
          "width": 387,
          "height": 165
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 2,
          "y": 190,
          "width": 387,
          "height": 165
        },
        "foot": {
          "x": 195,
          "y": 330
        },
        "hand": {
          "x": 245,
          "y": 330
        },
        "handRect": {
          "x": 1061,
          "y": 1146,
          "width": 40,
          "height": 40
        }
      }
    }
  },
  "guardian-variant": {
    "id": "guardian-variant",
    "texture": "actor-guardian-variant",
    "scale": 0.30423280423280424,
    "frames": {
      "idle": {
        "rect": {
          "x": 98,
          "y": 20,
          "width": 218,
          "height": 386
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 98,
          "y": 20,
          "width": 218,
          "height": 386
        },
        "foot": {
          "x": 215,
          "y": 394
        },
        "hand": {
          "x": 176,
          "y": 222
        },
        "handRect": {
          "x": 156,
          "y": 202,
          "width": 40,
          "height": 40
        }
      },
      "walk-a": {
        "rect": {
          "x": 488,
          "y": 20,
          "width": 264,
          "height": 389
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 70,
          "y": 20,
          "width": 264,
          "height": 389
        },
        "foot": {
          "x": 200,
          "y": 390
        },
        "hand": {
          "x": 95,
          "y": 243
        },
        "handRect": {
          "x": 493,
          "y": 223,
          "width": 40,
          "height": 40
        }
      },
      "walk-b": {
        "rect": {
          "x": 926,
          "y": 24,
          "width": 246,
          "height": 382
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 90,
          "y": 24,
          "width": 246,
          "height": 382
        },
        "foot": {
          "x": 198,
          "y": 384
        },
        "hand": {
          "x": 207,
          "y": 219
        },
        "handRect": {
          "x": 1023,
          "y": 199,
          "width": 40,
          "height": 40
        }
      },
      "windup": {
        "rect": {
          "x": 73,
          "y": 439,
          "width": 308,
          "height": 382
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 73,
          "y": 21,
          "width": 308,
          "height": 382
        },
        "foot": {
          "x": 209,
          "y": 389
        },
        "hand": {
          "x": 111,
          "y": 80
        },
        "handRect": {
          "x": 91,
          "y": 478,
          "width": 40,
          "height": 40
        }
      },
      "strike": {
        "rect": {
          "x": 479,
          "y": 447,
          "width": 277,
          "height": 375
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 61,
          "y": 29,
          "width": 277,
          "height": 375
        },
        "foot": {
          "x": 200,
          "y": 390
        },
        "hand": {
          "x": 292,
          "y": 146
        },
        "handRect": {
          "x": 690,
          "y": 544,
          "width": 40,
          "height": 40
        }
      },
      "cast": {
        "rect": {
          "x": 911,
          "y": 439,
          "width": 291,
          "height": 384
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 75,
          "y": 21,
          "width": 291,
          "height": 384
        },
        "foot": {
          "x": 206,
          "y": 393
        },
        "hand": {
          "x": 170,
          "y": 219
        },
        "handRect": {
          "x": 986,
          "y": 617,
          "width": 40,
          "height": 40
        }
      },
      "dodge": {
        "rect": {
          "x": 48,
          "y": 899,
          "width": 318,
          "height": 335
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 48,
          "y": 63,
          "width": 318,
          "height": 335
        },
        "foot": {
          "x": 165,
          "y": 371
        },
        "hand": {
          "x": 180,
          "y": 214
        },
        "handRect": {
          "x": 160,
          "y": 1030,
          "width": 40,
          "height": 40
        }
      },
      "recoil": {
        "rect": {
          "x": 453,
          "y": 857,
          "width": 280,
          "height": 376
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 35,
          "y": 21,
          "width": 280,
          "height": 376
        },
        "foot": {
          "x": 196,
          "y": 381
        },
        "hand": {
          "x": 148,
          "y": 172
        },
        "handRect": {
          "x": 546,
          "y": 988,
          "width": 40,
          "height": 40
        }
      },
      "defeated": {
        "rect": {
          "x": 836,
          "y": 1023,
          "width": 388,
          "height": 168
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 0,
          "y": 187,
          "width": 388,
          "height": 168
        },
        "foot": {
          "x": 195,
          "y": 330
        },
        "hand": {
          "x": 245,
          "y": 330
        },
        "handRect": {
          "x": 1061,
          "y": 1146,
          "width": 40,
          "height": 40
        }
      }
    }
  },
  "shadow-guardian": {
    "id": "shadow-guardian",
    "texture": "actor-shadow-guardian",
    "scale": 0.36,
    "frames": {
      "idle": {
        "rect": {
          "x": 66,
          "y": 15,
          "width": 298,
          "height": 376
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 66,
          "y": 15,
          "width": 298,
          "height": 376
        },
        "foot": {
          "x": 213,
          "y": 373
        },
        "hand": {
          "x": 157,
          "y": 221
        },
        "handRect": {
          "x": 132,
          "y": 196,
          "width": 50,
          "height": 50
        }
      },
      "walk-a": {
        "rect": {
          "x": 469,
          "y": 17,
          "width": 306,
          "height": 375
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 51,
          "y": 17,
          "width": 306,
          "height": 375
        },
        "foot": {
          "x": 191,
          "y": 369
        },
        "hand": {
          "x": 164,
          "y": 231
        },
        "handRect": {
          "x": 557,
          "y": 206,
          "width": 50,
          "height": 50
        }
      },
      "walk-b": {
        "rect": {
          "x": 886,
          "y": 17,
          "width": 305,
          "height": 379
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 50,
          "y": 17,
          "width": 305,
          "height": 379
        },
        "foot": {
          "x": 191,
          "y": 367
        },
        "hand": {
          "x": 91,
          "y": 219
        },
        "handRect": {
          "x": 902,
          "y": 194,
          "width": 50,
          "height": 50
        }
      },
      "windup": {
        "rect": {
          "x": 57,
          "y": 424,
          "width": 348,
          "height": 394
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 57,
          "y": 6,
          "width": 348,
          "height": 394
        },
        "foot": {
          "x": 218,
          "y": 382
        },
        "hand": {
          "x": 137,
          "y": 36
        },
        "handRect": {
          "x": 112,
          "y": 429,
          "width": 50,
          "height": 50
        }
      },
      "strike": {
        "rect": {
          "x": 456,
          "y": 442,
          "width": 351,
          "height": 373
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 38,
          "y": 24,
          "width": 351,
          "height": 373
        },
        "foot": {
          "x": 205,
          "y": 374
        },
        "hand": {
          "x": 355,
          "y": 130
        },
        "handRect": {
          "x": 748,
          "y": 523,
          "width": 50,
          "height": 50
        }
      },
      "cast": {
        "rect": {
          "x": 877,
          "y": 434,
          "width": 330,
          "height": 377
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 41,
          "y": 16,
          "width": 330,
          "height": 377
        },
        "foot": {
          "x": 203,
          "y": 379
        },
        "hand": {
          "x": 148,
          "y": 199
        },
        "handRect": {
          "x": 959,
          "y": 592,
          "width": 50,
          "height": 50
        }
      },
      "dodge": {
        "rect": {
          "x": 43,
          "y": 907,
          "width": 365,
          "height": 313
        },
        "source": {
          "width": 418,
          "height": 418
        },
        "trim": {
          "x": 43,
          "y": 71,
          "width": 365,
          "height": 313
        },
        "foot": {
          "x": 239,
          "y": 364
        },
        "hand": {
          "x": 85,
          "y": 233
        },
        "handRect": {
          "x": 60,
          "y": 1044,
          "width": 50,
          "height": 50
        }
      },
      "recoil": {
        "rect": {
          "x": 439,
          "y": 851,
          "width": 339,
          "height": 382
        },
        "source": {
          "width": 392,
          "height": 418
        },
        "trim": {
          "x": 21,
          "y": 15,
          "width": 339,
          "height": 382
        },
        "foot": {
          "x": 235,
          "y": 375
        },
        "hand": {
          "x": 75,
          "y": 209
        },
        "handRect": {
          "x": 468,
          "y": 1020,
          "width": 50,
          "height": 50
        }
      },
      "defeated": {
        "rect": {
          "x": 825,
          "y": 959,
          "width": 418,
          "height": 197
        },
        "source": {
          "width": 444,
          "height": 418
        },
        "trim": {
          "x": 15,
          "y": 123,
          "width": 418,
          "height": 197
        },
        "foot": {
          "x": 225,
          "y": 305
        },
        "hand": {
          "x": 310,
          "y": 289
        },
        "handRect": {
          "x": 1095,
          "y": 1100,
          "width": 50,
          "height": 50
        }
      }
    }
  }
} as const;

export const weaponDefinitions = {
  "blade": {
    "id": "blade",
    "texture": "actor-equipment",
    "frame": "blade",
    "rect": {
      "x": 236,
      "y": 117,
      "width": 216,
      "height": 1042
    },
    "source": {
      "width": 627,
      "height": 1254
    },
    "trim": {
      "x": 236,
      "y": 117,
      "width": 216,
      "height": 1042
    },
    "grip": {
      "x": 342,
      "y": 966
    },
    "scale": 0.1
  },
  "staff": {
    "id": "staff",
    "texture": "actor-equipment",
    "frame": "staff",
    "rect": {
      "x": 829,
      "y": 18,
      "width": 144,
      "height": 1218
    },
    "source": {
      "width": 627,
      "height": 1254
    },
    "trim": {
      "x": 202,
      "y": 18,
      "width": 144,
      "height": 1218
    },
    "grip": {
      "x": 273.5,
      "y": 960
    },
    "scale": 0.115
  }
} as const;

