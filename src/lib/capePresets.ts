export interface CapePreset {
  id: string
  name: string
  url: string
  /** Mojang texture hash for matching licensed account capes. */
  texture?: string
}

export const CAPE_PRESETS: CapePreset[] = [
  { id: 'founder', name: 'Основатель', url: '/capes/founder.png' },
  { id: 'bughunter', name: 'Охотник', url: '/capes/bughunter.png' },
  { id: 'exterminator', name: 'Истребитель', url: '/capes/exterminator.png' },
  { id: 'marathon', name: 'Марафонец', url: '/capes/marathon.png' },
  { id: 'legend', name: 'Легенда', url: '/capes/legend.png' },
  { id: 'favorite', name: 'Любимец', url: '/capes/favorite.png' },
  { id: 'veteran', name: 'Ветеран', url: '/capes/veteran.png' },
  { id: 'champion', name: 'Чемпион', url: '/capes/champion.png' },
  { id: 'wanderer', name: 'Путник', url: '/capes/wanderer.png' },
  { id: 'warden', name: 'Страж', url: '/capes/warden.png' },
  { id: 'titan', name: 'Титан', url: '/capes/titan.png' },
  { id: 'oneblock', name: 'OneBlock', url: '/capes/oneblock.png' },
  { id: 'mojang-migrator', name: 'Переселенец', url: '/capes/mojang-migrator.png', texture: '2340c0e03dd24a11b15a8b33c2a7e9e32abb2051b2481d0ba7defd635ca7a933' },
  { id: 'mojang-vanilla', name: 'Vanilla', url: '/capes/mojang-vanilla.png', texture: 'f9a76537647989f9a0b6d001e320dac591c359e9e61a31f4ce11c88f207f0ad4' },
  { id: 'mojang-cherry', name: 'Сакура', url: '/capes/mojang-cherry.png', texture: 'afd553b39358a24edfe3b8a9a939fa5fa4faa4d9a9c3d6af8eafb377fa05c2bb' },
  { id: 'mojang-pan', name: 'Pan', url: '/capes/mojang-pan.png', texture: '28de4a81688ad18b49e735a273e086c18f1e3966956123ccb574034c06f5d336' },
  { id: 'mojang-mojang', name: 'Mojang Studios', url: '/capes/mojang-mojang.png', texture: '9e507afc56359978a3eb3e32367042b853cddd0995d17d0da995662913fb00f7' },
  { id: 'mojang-anniv15', name: '15 лет', url: '/capes/mojang-anniv15.png', texture: 'cd9d82ab17fd92022dbd4a86cde4c382a7540e117fae7b9a2853658505a80625' },
  { id: 'mojang-cobalt', name: 'Cobalt', url: '/capes/mojang-cobalt.png', texture: 'ca35c56efe71ed290385f4ab5346a1826b546a54d519e6a3ff01efa01acce81' },
  { id: 'mojang-minecon2011', name: 'MineCon 2011', url: '/capes/mojang-minecon2011.png', texture: '953cac8b779fe41383e675ee2b86071a71658f2180f56fbce8aa315ea70e2ed6' },
  { id: 'mojang-minecon2012', name: 'MineCon 2012', url: '/capes/mojang-minecon2012.png', texture: 'a2e8d97ec79100e90a75d369d1b3ba81273c4f82bc1b737e934eed4a854be1b6' },
  { id: 'mojang-minecon2013', name: 'MineCon 2013', url: '/capes/mojang-minecon2013.png', texture: '153b1a0dfcbae953cdeb6f2c2bf6bf79943239b1372780da44bcbb29273131da' },
  { id: 'mojang-minecon2015', name: 'MineCon 2015', url: '/capes/mojang-minecon2015.png', texture: 'b0cc08840700447322d953a02b965f1d65a13a603bf64b17c803c21446fe1635' },
  { id: 'mojang-minecon2016', name: 'MineCon 2016', url: '/capes/mojang-minecon2016.png', texture: 'e7dfea16dc83c97df01a12fabbd1216359c0cd0ea42f9999b6e97c584963e980' },
  { id: 'mojang-mapmaker', name: 'MapMaker', url: '/capes/mojang-mapmaker.png', texture: '17912790ff164b93196f08ba71d0e62129304776d0f347334f8a6eae509f8a56' },
  { id: 'mojang-purple-heart', name: 'Purple Heart', url: '/capes/mojang-purple-heart.png', texture: 'cb40a92e32b57fd732a00fc325e7afb00a7ca74936ad50d8e860152e482cfbde' },
  { id: 'mojang-follower-s', name: 'Follower’s', url: '/capes/mojang-follower-s.png', texture: '569b7f2a1d00d26f30efe3f9ab9ac817b1e6d35f4f3cfb0324ef2d328223d350' },
  { id: 'mojang-mcc-15th-year', name: 'MCC 15th Year', url: '/capes/mojang-mcc-15th-year.png', texture: '56c35628fe1c4d59dd52561a3d03bfa4e1a76d397c8b9c476c2f77cb6aebb1df' },
  { id: 'mojang-minecraft-experience', name: 'Minecraft Experience', url: '/capes/mojang-minecraft-experience.png', texture: '7658c5025c77cfac7574aab3af94a46a8886e3b7722a895255fbf22ab8652434' },
  { id: 'mojang-mojang-office', name: 'Mojang Office', url: '/capes/mojang-mojang-office.png', texture: '5c29410057e32abec02d870ecb52ec25fb45ea81e785a7854ae8429d7236ca26' },
  { id: 'mojang-menace', name: 'Menace', url: '/capes/mojang-menace.png', texture: 'dbc21e222528e30dc88445314f7be6ff12d3aeebc3c192054fba7e3b3f8c77b1' },
  { id: 'mojang-home', name: 'Home', url: '/capes/mojang-home.png', texture: '1de21419009db483900da6298a1e6cbf9f1bc1523a0dcdc16263fab150693edd' },
  { id: 'mojang-yearn', name: 'Yearn', url: '/capes/mojang-yearn.png', texture: '308b32a9e303155a0b4262f9e5483ad4a22e3412e84fe8385a0bdd73dc41fa89' },
  { id: 'mojang-common', name: 'Common', url: '/capes/mojang-common.png', texture: '5ec930cdd2629c8771655c60eebeb867b4b6559b0e6d3bc71c40c96347fa03f0' },
  { id: 'mojang-founders', name: 'Founder\'s', url: '/capes/mojang-founders.png', texture: '99aba02ef05ec6aa4d42db8ee43796d6cd50e4b2954ab29f0caeb85f96bf52a1' },
  { id: 'mojang-copper', name: 'Copper', url: '/capes/mojang-copper.png', texture: '5e6f3193e74cd16cdd6637d9bae5484e3a37ff2a14c2d157c659a07810b1bdca' },
  { id: 'mojang-zombie-horse', name: 'Zombie Horse', url: '/capes/mojang-zombie-horse.png', texture: 'a3f6e4f14801f3ea55e3d95b9b4ef3b5e8802d947f669de93d6ec4b9354a436b' },
  { id: 'mojang-moonlight-trail', name: 'Moonlight Trail', url: '/capes/mojang-moonlight-trail.png', texture: 'fe8a02dfe9e390e44ff33d69feef9d3943f76d3901015bbd50f0b67722d288bd' },
  { id: 'mojang-crafter', name: 'Crafter', url: '/capes/mojang-crafter.png', texture: '479eacefa3cdd7aca94207f36c0dd449653ddf259daf40544a5866baf05eee22' },
  { id: 'mojang-builder', name: 'Builder', url: '/capes/mojang-builder.png', texture: '2c579968c64c1719740fd8c2a451461879b238002574fce48f7d1a7c36a1c7d4' },
  { id: 'mojang-hero', name: 'Hero', url: '/capes/mojang-hero.png', texture: 'bb384a1079b9a6f2811520c7991b6e8150d02e5a96457e44509e30822f72f38e' },
  { id: 'mojang-twisted', name: 'Twisted', url: '/capes/mojang-twisted.png', texture: '24aafc451aa2cc34ddc7265211678585c0ef4da4d32edb75ecec1bd8b5408381' },
  { id: 'mojang-aurora', name: 'Aurora', url: '/capes/mojang-aurora.png', texture: '7c418dfbd37412a55e9f1425c9807a591ad10cf71b1edb576a587be9114c277f' },
  { id: 'mojang-snow-golem', name: 'Snow Golem', url: '/capes/mojang-snow-golem.png', texture: '8ceca07cadf7ab8ece2cb9506f440ea3c69c28f6e0aec1c01b7c0e995ab40295' },
  { id: 'mojang-mojang-2', name: 'Mojang', url: '/capes/mojang-mojang-2.png', texture: '5786fe99be377dfb6858859f926c4dbc995751e91cee373468c5fbf4865e7151' },
  { id: 'mojang-mojang-old', name: 'Mojang-old', url: '/capes/mojang-mojang-old.png', texture: '8f120319222a9f4a104e2f5cb97b2cda93199a2ee9e1585cb8d09d6f687cb761' },
  { id: 'mojang-scrollschamp', name: 'ScrollsChamp', url: '/capes/mojang-scrollschamp.png', texture: '3efadf6510961830f9fcc077f19b4daf286d502b5f5aafbd807c7bbffcaca245' },
  { id: 'mojang-moderator', name: 'Moderator', url: '/capes/mojang-moderator.png', texture: 'ae677f7d98ac70a533713518416df4452fe5700365c09cf45d0d156ea9396551' },
  { id: 'mojang-translator', name: 'Translator', url: '/capes/mojang-translator.png', texture: '1bf91499701404e21bd46b0191d63239a4ef76ebde88d27e4d430ac211df681e' },
  { id: 'mojang-translator-chinese', name: 'Translator-Chinese', url: '/capes/mojang-translator-chinese.png', texture: '2262fb1d24912209490586ecae98aca8500df3eff91f2a07da37ee524e7e3cb6' },
  { id: 'mojang-cheapsh0t', name: 'cheapsh0t', url: '/capes/mojang-cheapsh0t.png', texture: 'ca29f5dd9e94fb1748203b92e36b66fda80750c87ebc18d6eafdb0e28cc1d05f' },
  { id: 'mojang-turtle', name: 'Turtle', url: '/capes/mojang-turtle.png', texture: '5048ea61566353397247d2b7d946034de926b997d5e66c86483dfb1e031aee95' },
  { id: 'mojang-prismarine', name: 'Prismarine', url: '/capes/mojang-prismarine.png', texture: 'd8f8d13a1adf9636a16c31d47f3ecc9bb8d8533108aa5ad2a01b13b1a0c55eac' },
  { id: 'mojang-mrmessiah', name: 'MrMessiah', url: '/capes/mojang-mrmessiah.png', texture: '2e002d5e1758e79ba51d08d92a0f3a95119f2f435ae7704916507b6c565a7da8' },
  { id: 'mojang-julianclark', name: 'JulianClark', url: '/capes/mojang-julianclark.png', texture: '23ec737f18bfe4b547c95935fc297dd767bb84ee55bfd855144d279ac9bfd9fe' },
  { id: 'mojang-dannybstyle', name: 'dannyBstyle', url: '/capes/mojang-dannybstyle.png', texture: 'bcfbe84c6542a4a5c213c1cacf8979b5e913dcb4ad783a8b80e3c4a7d5c8bdac' },
  { id: 'mojang-millionthsale', name: 'MillionthSale', url: '/capes/mojang-millionthsale.png', texture: '70efffaf86fe5bc089608d3cb297d3e276b9eb7a8f9f2fe6659c23a2d8b18edf' },
  { id: 'mojang-birthday', name: 'Birthday', url: '/capes/mojang-birthday.png', texture: '2056f2eebd759cce93460907186ef44e9192954ae12b227d817eb4b55627a7fc' },
  { id: 'mojang-test', name: 'Test', url: '/capes/mojang-test.png', texture: '7a93b1867eb599f2b76e6e1c30a0ddb530e6f4c7bce6515d1ba72b206df30e39' },
]

/** Capes opened for every account right now: every Mojang cape, not the custom Epoch ones. */
export const OPEN_CAPE_IDS = new Set(
  CAPE_PRESETS.filter((preset) => preset.id.startsWith('mojang-')).map((preset) => preset.id),
)
