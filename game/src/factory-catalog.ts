// Content-addressed, optional factory images. Metadata is small; pixels load only for the selected squad.
import { heroCatalog } from './hero-atlases.js';
export const factoryCatalog = [
  ...heroCatalog,
  {
    "key": "factory-ivan-birch",
    "file": "actors/factory-ivan-birch-d8f618a925937d86.webp",
    "bytes": 67104,
    "sha256": "d8f618a925937d86ff398ec4f0880d77fa99a95b5dffdb8f9a5153f4c29ff294",
    "width": 1524,
    "height": 196
  },
  {
    "key": "factory-ivan-hunter",
    "file": "actors/factory-ivan-hunter-85274fc2dbac7996.webp",
    "bytes": 56242,
    "sha256": "85274fc2dbac79966e1001bc08a0e88b031a7b834115ab22c487a5ba0e9fd4a0",
    "width": 1518,
    "height": 161
  },
  {
    "key": "factory-ivan-prince",
    "file": "actors/factory-ivan-prince-fc64e6d64791fd89.webp",
    "bytes": 279326,
    "sha256": "fc64e6d64791fd894da4a96b4365962b1a997943a84a59d5225ced9fd5dc930d",
    "width": 1513,
    "height": 801
  },
  {
    "key": "factory-ivan-travel",
    "file": "actors/factory-ivan-travel-e0e7d5ebcaeb170f.webp",
    "bytes": 280864,
    "sha256": "e0e7d5ebcaeb170fd646553b6d8747b65dfd5c90a233f06f18c5bb2b9e497b96",
    "width": 1513,
    "height": 801
  },
  {
    "key": "factory-yaga-broom",
    "file": "actors/factory-yaga-broom-f9ab768366371349.webp",
    "bytes": 73658,
    "sha256": "f9ab76836637134940e71987423251f6574f21aac65ce14d2a094f25e4a65b8a",
    "width": 1530,
    "height": 332
  },
  {
    "key": "factory-yaga-forest",
    "file": "actors/factory-yaga-forest-ae0490f9ef1b6c9b.webp",
    "bytes": 245758,
    "sha256": "ae0490f9ef1b6c9bc9ec2c6922647afd1e4088452f715b060cc47137e2e5e172",
    "width": 1530,
    "height": 751
  },
  {
    "key": "factory-yaga-staff",
    "file": "actors/factory-yaga-staff-05797db3508c3f80.webp",
    "bytes": 74716,
    "sha256": "05797db3508c3f80a80559407c4d4fcb0b3e9a8e5292a3b0a5dae17679eeaac8",
    "width": 1526,
    "height": 356
  },
  {
    "key": "factory-yaga-winter",
    "file": "actors/factory-yaga-winter-6a90aba67ffad2b3.webp",
    "bytes": 278966,
    "sha256": "6a90aba67ffad2b3d357c4aacb4d4c3dd474bfba0d6729b139357a0207e79289",
    "width": 1530,
    "height": 751
  }
] as const;
