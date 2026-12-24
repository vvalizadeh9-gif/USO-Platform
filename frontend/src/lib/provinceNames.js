// UEP keeps a province by its Persian name. The pages show the English one.
const ENGLISH = Object.freeze({
  'اردبیل': 'Ardabil',
  'آذربایجان شرقی': 'East Azerbaijan',
  'آذربایجان غربی': 'West Azerbaijan',
  'چهارمحال و بختیاری': 'Chaharmahal & Bakhtiari',
  'اصفهان': 'Isfahan',
  'مرکزی': 'Markazi',
  'قم': 'Qom',
  'یزد': 'Yazd',
  'البرز': 'Alborz',
  'مازندران': 'Mazandaran',
  'سمنان': 'Semnan',
  'تهران': 'Tehran',
  'گلستان': 'Golestan',
  'خراسان شمالی': 'North Khorasan',
  'خراسان رضوی': 'Razavi Khorasan',
  'خراسان جنوبی': 'South Khorasan',
  'گیلان': 'Gilan',
  'قزوین': 'Qazvin',
  'زنجان': 'Zanjan',
  'بوشهر': 'Bushehr',
  'فارس': 'Fars',
  'کهگیلویه و بویراحمد': 'Kohgiluyeh & Boyer-Ahmad',
  'هرمزگان': 'Hormozgan',
  'کرمان': 'Kerman',
  'سیستان و بلوچستان': 'Sistan & Baluchestan',
  'ایلام': 'Ilam',
  'خوزستان': 'Khuzestan',
  'لرستان': 'Lorestan',
  'همدان': 'Hamadan',
  'کرمانشاه': 'Kermanshah',
  'کردستان': 'Kurdistan',
})

/** Arabic ye and kaf, as some files have them. */
const persian = (name) => name.trim().replaceAll('\u064a', '\u06cc').replaceAll('\u0643', '\u06a9')

/** "گیلان" reads "Gilan". A name that is not known stays as it is. */
export const provinceName = (name) => (typeof name === 'string' ? ENGLISH[persian(name)] ?? name : '')
/** For a narrow list, the three that do not fit. The full name is the tooltip. */
const SHORT = Object.freeze({
  'Sistan & Baluchestan': 'Sistan & B.',
  'Kohgiluyeh & Boyer-Ahmad': 'Kohgiluyeh & B.',
  'Chaharmahal & Bakhtiari': 'Chaharmahal & B.',
})
export const shortProvince = (name) => SHORT[provinceName(name)] ?? provinceName(name)
/** What a person may type to find a province: both names. */
export const provinceWords = (name) => (name ? `${name} ${provinceName(name)}` : '')
/** Rows with a province's `name`, in English, A to Z. */
export const inEnglish = (rows = []) => rows.map((row) => ({ ...row, name: provinceName(row.name) }))
  .sort((a, b) => a.name.localeCompare(b.name))
