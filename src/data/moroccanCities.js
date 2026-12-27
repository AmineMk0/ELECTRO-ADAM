// Local suggestions only; never a delivery whitelist or a required exact match.
// Reference: HCP RGPH 2024, https://www.hcp.ma/file/242342/
// Arabic labels and common search aliases curated for input assistance.
const entries = [
  ['Casablanca', 'الدار البيضاء', 'casa', 'dar el beida', 'dar al bayda', 'الدارالبيضاء'],
  ['Rabat', 'الرباط'], ['Salé', 'سلا', 'sale'], ['Témara', 'تمارة', 'temara'],
  ['Kénitra', 'القنيطرة', 'kenitra'], ['Tanger', 'طنجة', 'tangier', 'tanja'],
  ['Fès', 'فاس', 'fes', 'fez'], ['Marrakech', 'مراكش', 'marrakesh'],
  ['Agadir', 'أكادير', 'اكادير'], ['Meknès', 'مكناس', 'meknes'],
  ['Oujda', 'وجدة'], ['Tétouan', 'تطوان', 'tetouan'], ['Safi', 'آسفي', 'اسفي'],
  ['El Jadida', 'الجديدة', 'eljadida'], ['Mohammedia', 'المحمدية', 'mohammadia'],
  ['Béni Mellal', 'بني ملال', 'beni mellal', 'benimellal'], ['Nador', 'الناظور', 'الناضور'],
  ['Khouribga', 'خريبكة'], ['Berkane', 'بركان'], ['Settat', 'سطات'],
  ['Taza', 'تازة'], ['Khémisset', 'الخميسات', 'khemisset'], ['Inezgane', 'إنزكان', 'انزكان'],
  ['Aït Melloul', 'آيت ملول', 'ait melloul', 'ايت ملول'], ['Larache', 'العرائش'],
  ['Ksar El Kébir', 'القصر الكبير', 'ksar el kebir', 'ksar lekbir'],
  ['Al Hoceïma', 'الحسيمة', 'al hoceima', 'alhoceima'], ['Ouarzazate', 'ورزازات'],
  ['Errachidia', 'الرشيدية', 'er rachidia'], ['Guelmim', 'كلميم', 'goulimine'],
  ['Laâyoune', 'العيون', 'laayoune', 'el aaiun'], ['Dakhla', 'الداخلة'],
  ['Taroudant', 'تارودانت', 'taroudannt'], ['Tiznit', 'تزنيت'], ['Essaouira', 'الصويرة'],
  ['Chefchaouen', 'شفشاون', 'chaouen'], ['Ouezzane', 'وزان', 'ouazzane'],
  ['Sidi Kacem', 'سيدي قاسم'], ['Sidi Slimane', 'سيدي سليمان'], ['Sidi Bennour', 'سيدي بنور'],
  ['Sidi Ifni', 'سيدي إفني', 'سيدي افني'], ['Sidi Yahya El Gharb', 'سيدي يحيى الغرب'],
  ['Sidi Yahya Zaer', 'سيدي يحيى زعير', 'sidi yahya zaer'],
  ['Sidi Bouknadel', 'سيدي بوقنادل', 'bouknadel'], ['Sidi Rahal Chatai', 'سيدي رحال الشاطئ'],
  ['Skhirate', 'الصخيرات', 'skhirat'], ['Bouznika', 'بوزنيقة'], ['Benslimane', 'بنسليمان'],
  ['Berrechid', 'برشيد'], ['Bouskoura', 'بوسكورة'], ['Dar Bouazza', 'دار بوعزة'],
  ['Médiouna', 'مديونة', 'mediouna'], ['Tit Mellil', 'تيط مليل'], ['Lahraouyine', 'الهراويين'],
  ['Nouaceur', 'النواصر'], ['El Mansouria', 'المنصورية', 'mansouria'], ['Aïn Harrouda', 'عين حرودة'],
  ['Aïn Aouda', 'عين عودة'], ['Tiflet', 'تيفلت'], ['Rommani', 'الرماني'],
  ['Sidi Allal El Bahraoui', 'سيدي علال البحراوي', 'el bahraoui'],
  ['Souk El Arbaa', 'سوق الأربعاء', 'souk el arbaa du gharb'], ['Mehdia', 'المهدية'],
  ['Jorf El Melha', 'جرف الملحة'], ['Had Kourt', 'حد كورت'], ['Dar Gueddari', 'دار الكداري'],
  ['Asilah', 'أصيلة', 'assilah', 'اصيلة'], ['Mdiq', 'المضيق', "m'diq"],
  ['Fnideq', 'الفنيدق', 'fnidek'], ['Martil', 'مرتيل'], ['Oued Laou', 'واد لاو'],
  ['Ksar Sghir', 'القصر الصغير'], ['Imzouren', 'إمزورن', 'امزورن'],
  ['Bni Bouayach', 'بني بوعياش', 'beni bouayach'], ['Targuist', 'تارجيست'], ['Ajdir', 'أجدير'],
  ['Zaio', 'زايو'], ['Selouane', 'سلوان'], ['Zeghanghane', 'أزغنغان', 'zegangane'],
  ['Bni Ansar', 'بني أنصار', 'beni ensar', 'بني انصار'], ['Al Aaroui', 'العروي', 'el a aroui'],
  ['Driouch', 'الدريوش'], ['Midar', 'ميضار'], ['Ben Taieb', 'بن الطيب'], ['Ras El Ma', 'رأس الماء'],
  ['Ahfir', 'أحفير', 'احفير'], ['Saïdia', 'السعيدية', 'saidia'], ['Aklim', 'أكليم'],
  ['Taourirt', 'تاوريرت'], ['El Aïoun Sidi Mellouk', 'العيون سيدي ملوك', 'el aioun'],
  ['Debdou', 'دبدو'], ['Guercif', 'جرسيف'], ['Jerada', 'جرادة'], ['Touissit', 'تويسيت'],
  ['Bouarfa', 'بوعرفة'], ['Figuig', 'فجيج'], ['Bni Drar', 'بني درار'],
  ['Sefrou', 'صفرو'], ['Bhalil', 'البهاليل'], ['El Menzel', 'المنزل'], ['Imouzzer Kandar', 'إيموزار كندر'],
  ['Moulay Yacoub', 'مولاي يعقوب'], ['Taounate', 'تاونات'], ['Tissa', 'تيسة'],
  ['Karia Ba Mohamed', 'قرية با محمد', 'kariat ba mohamed'], ['Ghafsai', 'غفساي'],
  ['Boulemane', 'بولمان'], ['Missour', 'ميسور'], ['Outat El Haj', 'أوطاط الحاج'],
  ['Aknoul', 'أكنول'], ['Tahla', 'تاهلة'], ['Oued Amlil', 'واد أمليل'],
  ['El Hajeb', 'الحاجب'], ['Aïn Taoujdate', 'عين تاوجطات', 'ain taoujdate'],
  ['Boufekrane', 'بوفكران'], ['El Hajjeb', 'الحاجب'], ['Sabaa Aiyoun', 'سبع عيون'],
  ['Ifrane', 'إفران', 'ايفران', 'افران'], ['Azrou', 'أزرو', 'ازرو'],
  ['Khénifra', 'خنيفرة', 'khenifra'], ['Mrirte', 'مريرت'], ['Midelt', 'ميدلت'], ['Er Rich', 'الريش', 'rich'],
  ['Azilal', 'أزيلال', 'ازيلال'], ['Demnate', 'دمنات'], ['Afourar', 'أفورار'], ['Bzou', 'بزو'],
  ['Fquih Ben Salah', 'الفقيه بن صالح', 'fkih ben salah'], ['Souk Sebt Oulad Nemma', 'سوق السبت أولاد النمة'],
  ['Kasba Tadla', 'قصبة تادلة'], ['Ouaouizeght', 'واويزغت'], ['El Ksiba', 'القصيبة'],
  ['Oued Zem', 'وادي زم'], ['Boujaad', 'أبي الجعد', 'bejaad', 'ابي الجعد'],
  ['Ben Ahmed', 'ابن أحمد', 'benahmed'], ['El Borouj', 'البروج'], ['Oulad Abbou', 'أولاد عبو'],
  ['El Gara', 'الكارة'], ['Loulad', 'لولاد'], ['Zemamra', 'الزمامرة'], ['Bir Jdid', 'البئر الجديد'],
  ['Azemmour', 'أزمور', 'ازمور'], ['Oualidia', 'الوليدية'], ['Youssoufia', 'اليوسفية'],
  ['Echemmaia', 'الشماعية', 'chemaia'], ['Benguerir', 'ابن جرير', 'ben guerir'], ['Sidi Bou Othmane', 'سيدي بوعثمان'],
  ['El Kelaa des Sraghna', 'قلعة السراغنة', 'kelaat sraghna'], ['El Attaouia', 'العطاوية'],
  ['Tamallalt', 'تملالت'], ['Chichaoua', 'شيشاوة'], ['Imintanoute', 'إيمنتانوت'],
  ['Aït Ourir', 'آيت أورير', 'ait ourir'], ['Amizmiz', 'أمزميز'], ['Tahannaout', 'تحناوت'],
  ['Tamanar', 'تمنار'], ['Smimou', 'سميمو'], ['Talmest', 'تالمست'],
  ['Oulad Teima', 'أولاد تايمة', 'oulad teima', 'ouled teima'], ['Aït Iaaza', 'آيت إيعزة'],
  ['Oulad Berhil', 'أولاد برحيل'], ['Aoulouz', 'أولوز'], ['Taliouine', 'تالوين'],
  ['El Guerdane', 'الكردان'], ['Biougra', 'بيوكرى'], ['Aït Baha', 'آيت باها'],
  ['Dcheira El Jihadia', 'الدشيرة الجهادية', 'dcheira'], ['Lqliaa', 'القليعة', 'leqliaa'],
  ['Taghazout', 'تغازوت'], ['Tafraout', 'تافراوت'], ['Tata', 'طاطا'], ['Akka', 'أقا'], ['Foum Zguid', 'فم زكيد'],
  ['Zagora', 'زاكورة'], ['Agdz', 'أكدز', 'agdez'], ['Tinghir', 'تنغير', 'tinerhir'],
  ['Boumalne Dadès', 'بومالن دادس', 'boumalne dades'], ['Kelaat Mgouna', 'قلعة مكونة', 'kelaat mgouna'],
  ['Taznakht', 'تازناخت'], ['Skoura', 'سكورة'], ['Erfoud', 'أرفود', 'ارفود'],
  ['Rissani', 'الريصاني'], ['Goulmima', 'كلميمة'], ['Jorf', 'الجرف'], ['Boudnib', 'بودنيب'],
  ['Assa', 'آسا', 'asa'], ['Zag', 'الزاك'], ['Bouizakarne', 'بويزكارن'],
  ['Tan-Tan', 'طانطان', 'tan tan'], ['El Ouatia', 'الوطية'], ['Tarfaya', 'طرفاية'],
  ['Boujdour', 'بوجدور'], ['Es-Semara', 'السمارة', 'smara'], ['El Marsa', 'المرسى'],
];

export function normalizeCitySearch(value) {
  return String(value).normalize('NFD').replace(/\p{M}/gu, '').replace(/ـ/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/œ/g, 'oe')
    .toLocaleLowerCase('fr').replace(/[^\p{L}\p{N}]/gu, '');
}

// Group aliases under one city, including alternate spellings in the seed list.
export const moroccanCities = [...entries.reduce((map, [fr, ar, ...aliases]) => {
  const existing = map.get(ar);
  if (existing) existing.aliases.push(fr, ...aliases);
  else map.set(ar, { fr, ar, aliases });
  return map;
}, new Map()).values()];

const searchable = moroccanCities.map(city => ({ city, keys: [city.fr, city.ar, ...city.aliases].map(normalizeCitySearch) }));

export function suggestMoroccanCities(query, limit = 8) {
  const key = normalizeCitySearch(query);
  if (!key) return [];
  return searchable.filter(({ keys }) => keys.some(value => value.includes(key)))
    .sort((a, b) => Number(b.keys.some(value => value.startsWith(key))) - Number(a.keys.some(value => value.startsWith(key))))
    .slice(0, limit).map(({ city }) => city);
}
