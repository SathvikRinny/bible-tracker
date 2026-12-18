/* Bible book data and the custom reading order for the plan.
 * Works in the browser (window.BibleData) and in Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BibleData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // [key, name, chapters] in canonical order.
  var BOOKS = [
    ['Gen', 'Genesis', 50], ['Exod', 'Exodus', 40], ['Lev', 'Leviticus', 27],
    ['Num', 'Numbers', 36], ['Deut', 'Deuteronomy', 34], ['Josh', 'Joshua', 24],
    ['Judg', 'Judges', 21], ['Ruth', 'Ruth', 4], ['1Sam', '1 Samuel', 31],
    ['2Sam', '2 Samuel', 24], ['1Kgs', '1 Kings', 22], ['2Kgs', '2 Kings', 25],
    ['1Chr', '1 Chronicles', 29], ['2Chr', '2 Chronicles', 36], ['Ezra', 'Ezra', 10],
    ['Neh', 'Nehemiah', 13], ['Esth', 'Esther', 10], ['Job', 'Job', 42],
    ['Ps', 'Psalms', 150], ['Prov', 'Proverbs', 31], ['Eccl', 'Ecclesiastes', 12],
    ['Song', 'Song of Songs', 8], ['Isa', 'Isaiah', 66], ['Jer', 'Jeremiah', 52],
    ['Lam', 'Lamentations', 5], ['Ezek', 'Ezekiel', 48], ['Dan', 'Daniel', 12],
    ['Hos', 'Hosea', 14], ['Joel', 'Joel', 3], ['Amos', 'Amos', 9],
    ['Obad', 'Obadiah', 1], ['Jonah', 'Jonah', 4], ['Mic', 'Micah', 7],
    ['Nah', 'Nahum', 3], ['Hab', 'Habakkuk', 3], ['Zeph', 'Zephaniah', 3],
    ['Hag', 'Haggai', 2], ['Zech', 'Zechariah', 14], ['Mal', 'Malachi', 4],
    ['Matt', 'Matthew', 28], ['Mark', 'Mark', 16], ['Luke', 'Luke', 24],
    ['John', 'John', 21], ['Acts', 'Acts', 28], ['Rom', 'Romans', 16],
    ['1Cor', '1 Corinthians', 16], ['2Cor', '2 Corinthians', 13], ['Gal', 'Galatians', 6],
    ['Eph', 'Ephesians', 6], ['Phil', 'Philippians', 4], ['Col', 'Colossians', 4],
    ['1Thess', '1 Thessalonians', 5], ['2Thess', '2 Thessalonians', 3], ['1Tim', '1 Timothy', 6],
    ['2Tim', '2 Timothy', 4], ['Titus', 'Titus', 3], ['Phlm', 'Philemon', 1],
    ['Heb', 'Hebrews', 13], ['Jas', 'James', 5], ['1Pet', '1 Peter', 5],
    ['2Pet', '2 Peter', 3], ['1John', '1 John', 5], ['2John', '2 John', 1],
    ['3John', '3 John', 1], ['Jude', 'Jude', 1], ['Rev', 'Revelation', 22]
  ];

  var books = BOOKS.map(function (b, i) {
    return { key: b[0], name: b[1], chapters: b[2], index: i, testament: i < 39 ? 'ot' : 'nt' };
  });
  var byKey = {};
  books.forEach(function (b) { byKey[b.key] = b; });

  function chapterId(key, ch) { return key + '.' + ch; }
  function parseId(id) {
    var i = id.lastIndexOf('.');
    return { key: id.slice(0, i), ch: Number(id.slice(i + 1)) };
  }
  function range(from, to) {
    var out = [];
    for (var i = from; i <= to; i++) out.push(i);
    return out;
  }
  function keysBetween(a, b) {
    return books.slice(byKey[a].index, byKey[b].index + 1).map(function (x) { return x.key; });
  }

  // Reading order, taken from the earlier "What's left" plan: the books run
  // in Bible order with blocks of Psalms placed between them.
  // Each entry is [book] for the whole book or [book, from, to].
  var ORDER = [
    ['Gen'], ['Ps', 1, 17], ['Exod'], ['Lev'], ['Num'], ['Ps', 18, 34], ['Deut'],
    ['Josh'], ['Judg'], ['Ruth'], ['Ps', 35, 51],
    ['1Sam'], ['2Sam'], ['Ps', 52, 68],
    ['1Kgs'], ['2Kgs'], ['Ps', 69, 85],
    ['1Chr'], ['2Chr'], ['Ezra'], ['Neh'], ['Esth'], ['Ps', 86, 102],
    ['Job'], ['Prov'], ['Eccl'], ['Song'], ['Ps', 103, 119],
    ['Isa'], ['Jer'], ['Lam'], ['Ps', 120, 136],
    ['Ezek'], ['Dan'], ['Hos'], ['Joel'], ['Amos'], ['Obad'], ['Jonah'], ['Mic'],
    ['Nah'], ['Hab'], ['Zeph'], ['Hag'], ['Zech'], ['Mal'], ['Ps', 137, 150]
  ]
    .concat(keysBetween('Matt', 'Rev').map(function (k) { return [k]; }));  // Matthew–Acts already read

  var order = [];
  ORDER.forEach(function (seg) {
    var key = seg[0], from = seg[1] || 1, to = seg[2] || byKey[key].chapters;
    range(from, to).forEach(function (ch) { order.push(chapterId(key, ch)); });
  });

  // Chapters treated as already read when the tracker is first opened.
  var preDone = [];
  keysBetween('Gen', 'Num').forEach(function (key) {
    range(1, byKey[key].chapters).forEach(function (ch) { preDone.push(chapterId(key, ch)); });
  });
  range(1, 15).forEach(function (ch) { preDone.push(chapterId('Deut', ch)); });
  // Deuteronomy 16–34 was finished on 9 Nov, the evening before the plan.
  var deutRest = range(16, 34).map(function (ch) { return chapterId('Deut', ch); });
  range(1, 20).forEach(function (ch) { preDone.push(chapterId('Ps', ch)); });
  // Gospels and Acts were finished in the earlier plan.
  var gospelsActs = [];
  keysBetween('Matt', 'Acts').forEach(function (key) {
    range(1, byKey[key].chapters).forEach(function (ch) { gospelsActs.push(chapterId(key, ch)); });
  });
  preDone = preDone.concat(deutRest, gospelsActs);
  // Chapters added to the starting point after the first release.
  var addedLater = deutRest.concat(gospelsActs);

  function build(segs) {
    var out = [];
    segs.forEach(function (seg) {
      var key = seg[0], from = seg[1] || 1, to = seg[2] || byKey[key].chapters;
      range(from, to).forEach(function (ch) { out.push(chapterId(key, ch)); });
    });
    return out;
  }

  // Genesis to Revelation, straight through.
  var bibleOrder = build(books.map(function (b) { return [b.key]; }));

  // For a first-time reader: start with the story of Jesus, then the big
  // stories of the Old Testament, with Psalms and Proverbs mixed in so no
  // stretch is long or heavy. The hardest books come later, once the
  // reading habit is settled. Every chapter is still covered.
  var beginnerOrder = build([
    ['Mark'], ['Ps', 1, 10], ['John'], ['Prov', 1, 10], ['Gen'], ['Ps', 11, 20],
    ['Luke'], ['Acts'], ['Ps', 21, 30], ['Exod', 1, 20], ['Ruth'], ['Jonah'], ['Esth'],
    ['Phil'], ['Jas'], ['Ps', 31, 45], ['1Sam'], ['2Sam'], ['Prov', 11, 20],
    ['Matt'], ['Rom'], ['Gal'], ['Eph'], ['Col'], ['Ps', 46, 60],
    ['1Kgs'], ['2Kgs'], ['Dan'], ['Prov', 21, 31], ['1Cor'], ['2Cor'], ['1Thess'], ['2Thess'],
    ['Ps', 61, 75], ['Josh'], ['Judg'], ['Heb'], ['1Pet'], ['2Pet'], ['1John'], ['2John'], ['3John'], ['Jude'],
    ['Ps', 76, 90], ['Ezra'], ['Neh'], ['Hag'], ['Zech'], ['Mal'], ['Isa'], ['Ps', 91, 105],
    ['Exod', 21, 40], ['Lev'], ['Num'], ['Deut'], ['1Tim'], ['2Tim'], ['Titus'], ['Phlm'], ['Ps', 106, 120],
    ['Job'], ['Eccl'], ['Song'], ['Jer'], ['Lam'], ['Ps', 121, 135],
    ['Ezek'], ['Hos'], ['Joel'], ['Amos'], ['Obad'], ['Mic'], ['Nah'], ['Hab'], ['Zeph'],
    ['1Chr'], ['2Chr'], ['Ps', 136, 150], ['Rev']
  ]);

  var orders = {
    lamp: { label: 'Books with Psalms between', note: 'Bible order, with a block of Psalms after every few books.', ids: order },
    bible: { label: 'Genesis to Revelation', note: 'Straight through, in Bible order.', ids: bibleOrder },
    beginner: { label: 'First-time reader path', note: 'Starts with the life of Jesus, then the great stories, with Psalms and Proverbs mixed in.', ids: beginnerOrder }
  };

  // One line on what each book is about, shown next to the reading.
  var intros = {
    Gen: 'Beginnings: creation, the first family, and God’s promise to Abraham.',
    Exod: 'God frees Israel from slavery in Egypt and gives the Law at Sinai.',
    Lev: 'How a holy God can live among his people: offerings, feasts and clean living.',
    Num: 'Forty years in the wilderness, between the promise and the promised land.',
    Deut: 'Moses’ farewell speeches: remember God, love him, and obey.',
    Josh: 'Israel enters and settles the land God promised.',
    Judg: 'A cycle of turning away and rescue, as Israel has no king.',
    Ruth: 'A short, loyal love story that leads to King David.',
    '1Sam': 'Samuel, Saul and young David: Israel asks for a king.',
    '2Sam': 'David’s reign, his triumphs and his failures.',
    '1Kgs': 'Solomon’s wisdom and temple, then the kingdom splits in two.',
    '2Kgs': 'Kings good and bad, prophets like Elijah and Elisha, and exile.',
    '1Chr': 'Israel’s story retold, centred on David and worship.',
    '2Chr': 'The kings of Judah, from Solomon to the exile, told as a call to return.',
    Ezra: 'Exiles come home and rebuild the temple.',
    Neh: 'Nehemiah rebuilds Jerusalem’s walls and renews the people.',
    Esth: 'A Jewish queen risks her life to save her people.',
    Job: 'A good man suffers, and wrestles honestly with God.',
    Ps: 'Songs and prayers for every mood: praise, lament, trust and thanks.',
    Prov: 'Short, practical wisdom for everyday life.',
    Eccl: 'A search for meaning: what really lasts “under the sun”.',
    Song: 'A poem celebrating love between a bride and groom.',
    Isa: 'Judgement and hope, with promises of a coming servant-king.',
    Jer: 'A tearful prophet warns Jerusalem, and promises a new covenant.',
    Lam: 'Five poems of grief over fallen Jerusalem.',
    Ezek: 'Visions of God’s glory, judgement, and dry bones coming to life.',
    Dan: 'Faithful in exile: the lions’ den, and visions of God’s kingdom.',
    Hos: 'God’s love for unfaithful Israel, pictured in a prophet’s marriage.',
    Joel: 'A locust plague, a call to return, and the promise of God’s Spirit.',
    Amos: 'A farmer-prophet calls for justice for the poor.',
    Obad: 'The shortest book: judgement on proud Edom.',
    Jonah: 'A runaway prophet, a great fish, and God’s mercy to enemies.',
    Mic: 'Do justice, love mercy, walk humbly; and a ruler from Bethlehem.',
    Nah: 'The fall of Nineveh, a cruel empire.',
    Hab: 'A prophet questions God and learns to trust him.',
    Zeph: 'The day of the Lord, and joy for a humble remnant.',
    Hag: 'Get your priorities right: rebuild God’s house.',
    Zech: 'Visions of hope and a humble king riding on a donkey.',
    Mal: 'The last Old Testament voice: return to God, a messenger is coming.',
    Matt: 'Jesus the promised King, and his teaching, like the Sermon on the Mount.',
    Mark: 'The shortest, fastest-moving account of Jesus’ life. A great place to start.',
    Luke: 'A careful account of Jesus’ life, full of care for outsiders.',
    John: 'Who Jesus is, told through signs and “I am” sayings, so you may believe.',
    Acts: 'The early church spreads the good news from Jerusalem to Rome.',
    Rom: 'Paul explains the good news: grace, faith and new life.',
    '1Cor': 'Advice to a messy church, including the famous chapter on love.',
    '2Cor': 'Paul’s heartfelt letter about strength in weakness.',
    Gal: 'Freedom in Christ, not by keeping rules.',
    Eph: 'God’s big plan in Christ and how to live it together.',
    Phil: 'A joyful letter from prison.',
    Col: 'Christ is above all things.',
    '1Thess': 'Encouragement for a young church, and hope in Jesus’ return.',
    '2Thess': 'Stand firm and keep working while you wait.',
    '1Tim': 'Paul’s guidance to a young leader on caring for a church.',
    '2Tim': 'Paul’s last letter: keep the faith and finish the race.',
    Titus: 'Sound teaching and good lives go together.',
    Phlm: 'A personal plea to welcome back a runaway slave as a brother.',
    Heb: 'Jesus is greater than everything that came before. Hold on.',
    Jas: 'Practical faith: real faith shows in how you live.',
    '1Pet': 'Hope and courage for Christians who suffer.',
    '2Pet': 'Grow in faith and watch out for false teachers.',
    '1John': 'God is love, and those who know him love one another.',
    '2John': 'Walk in truth and love.',
    '3John': 'Thanks for a generous friend.',
    Jude: 'Contend for the faith.',
    Rev: 'Visions of the end: Jesus wins, and God makes all things new.'
  };

  return {
    orders: orders,
    intros: intros,
    books: books,
    byKey: byKey,
    order: order,
    preDone: preDone,
    addedLater: addedLater,
    total: order.length,
    chapterId: chapterId,
    parseId: parseId
  };
});
