/* Verse of the day: well-known verses from the King James Version
 * (public domain). One is chosen per calendar day. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LampVerses = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var V = [
    ['Psalm 119:105', 'Thy word is a lamp unto my feet, and a light unto my path.'],
    ['John 3:16', 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.'],
    ['Proverbs 3:5–6', 'Trust in the LORD with all thine heart; and lean not unto thine own understanding. In all thy ways acknowledge him, and he shall direct thy paths.'],
    ['Philippians 4:13', 'I can do all things through Christ which strengtheneth me.'],
    ['Isaiah 40:31', 'But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint.'],
    ['Psalm 23:1', 'The LORD is my shepherd; I shall not want.'],
    ['Matthew 11:28', 'Come unto me, all ye that labour and are heavy laden, and I will give you rest.'],
    ['Romans 8:28', 'And we know that all things work together for good to them that love God, to them who are the called according to his purpose.'],
    ['Joshua 1:9', 'Have not I commanded thee? Be strong and of a good courage; be not afraid, neither be thou dismayed: for the LORD thy God is with thee whithersoever thou goest.'],
    ['Jeremiah 29:11', 'For I know the thoughts that I think toward you, saith the LORD, thoughts of peace, and not of evil, to give you an expected end.'],
    ['Psalm 46:10', 'Be still, and know that I am God: I will be exalted among the heathen, I will be exalted in the earth.'],
    ['Lamentations 3:22–23', 'It is of the LORD’s mercies that we are not consumed, because his compassions fail not. They are new every morning: great is thy faithfulness.'],
    ['Matthew 6:33', 'But seek ye first the kingdom of God, and his righteousness; and all these things shall be added unto you.'],
    ['Psalm 1:2', 'But his delight is in the law of the LORD; and in his law doth he meditate day and night.'],
    ['Hebrews 4:12', 'For the word of God is quick, and powerful, and sharper than any twoedged sword, piercing even to the dividing asunder of soul and spirit, and of the joints and marrow, and is a discerner of the thoughts and intents of the heart.'],
    ['John 14:6', 'Jesus saith unto him, I am the way, the truth, and the life: no man cometh unto the Father, but by me.'],
    ['1 John 4:19', 'We love him, because he first loved us.'],
    ['Galatians 5:22–23', 'But the fruit of the Spirit is love, joy, peace, longsuffering, gentleness, goodness, faith, meekness, temperance: against such there is no law.'],
    ['Psalm 119:11', 'Thy word have I hid in mine heart, that I might not sin against thee.'],
    ['Isaiah 41:10', 'Fear thou not; for I am with thee: be not dismayed; for I am thy God: I will strengthen thee; yea, I will help thee; yea, I will uphold thee with the right hand of my righteousness.'],
    ['Matthew 5:14', 'Ye are the light of the world. A city that is set on an hill cannot be hid.'],
    ['John 1:5', 'And the light shineth in darkness; and the darkness comprehended it not.'],
    ['Psalm 27:1', 'The LORD is my light and my salvation; whom shall I fear? the LORD is the strength of my life; of whom shall I be afraid?'],
    ['Romans 12:2', 'And be not conformed to this world: but be ye transformed by the renewing of your mind, that ye may prove what is that good, and acceptable, and perfect, will of God.'],
    ['1 Corinthians 13:13', 'And now abideth faith, hope, charity, these three; but the greatest of these is charity.'],
    ['Micah 6:8', 'He hath shewed thee, O man, what is good; and what doth the LORD require of thee, but to do justly, and to love mercy, and to walk humbly with thy God?'],
    ['Psalm 34:8', 'O taste and see that the LORD is good: blessed is the man that trusteth in him.'],
    ['James 1:22', 'But be ye doers of the word, and not hearers only, deceiving your own selves.'],
    ['Matthew 4:4', 'But he answered and said, It is written, Man shall not live by bread alone, but by every word that proceedeth out of the mouth of God.'],
    ['Psalm 118:24', 'This is the day which the LORD hath made; we will rejoice and be glad in it.'],
    ['Deuteronomy 31:6', 'Be strong and of a good courage, fear not, nor be afraid of them: for the LORD thy God, he it is that doth go with thee; he will not fail thee, nor forsake thee.'],
    ['Isaiah 26:3', 'Thou wilt keep him in perfect peace, whose mind is stayed on thee: because he trusteth in thee.'],
    ['John 8:12', 'Then spake Jesus again unto them, saying, I am the light of the world: he that followeth me shall not walk in darkness, but shall have the light of life.'],
    ['Philippians 4:6', 'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.'],
    ['Psalm 37:4', 'Delight thyself also in the LORD; and he shall give thee the desires of thine heart.'],
    ['Proverbs 16:3', 'Commit thy works unto the LORD, and thy thoughts shall be established.'],
    ['2 Corinthians 5:17', 'Therefore if any man be in Christ, he is a new creature: old things are passed away; behold, all things are become new.'],
    ['Psalm 19:1', 'The heavens declare the glory of God; and the firmament sheweth his handywork.'],
    ['Genesis 1:1', 'In the beginning God created the heaven and the earth.'],
    ['Psalm 139:14', 'I will praise thee; for I am fearfully and wonderfully made: marvellous are thy works; and that my soul knoweth right well.'],
    ['1 Peter 5:7', 'Casting all your care upon him; for he careth for you.'],
    ['Hebrews 11:1', 'Now faith is the substance of things hoped for, the evidence of things not seen.'],
    ['Psalm 121:1–2', 'I will lift up mine eyes unto the hills, from whence cometh my help. My help cometh from the LORD, which made heaven and earth.'],
    ['Romans 15:4', 'For whatsoever things were written aforetime were written for our learning, that we through patience and comfort of the scriptures might have hope.'],
    ['Joshua 1:8', 'This book of the law shall not depart out of thy mouth; but thou shalt meditate therein day and night, that thou mayest observe to do according to all that is written therein: for then thou shalt make thy way prosperous, and then thou shalt have good success.'],
    ['Isaiah 40:8', 'The grass withereth, the flower fadeth: but the word of our God shall stand for ever.'],
    ['Psalm 121:8', 'The LORD shall preserve thy going out and thy coming in from this time forth, and even for evermore.'],
    ['Matthew 7:7', 'Ask, and it shall be given you; seek, and ye shall find; knock, and it shall be opened unto you.'],
    ['Psalm 145:18', 'The LORD is nigh unto all them that call upon him, to all that call upon him in truth.'],
    ['John 15:5', 'I am the vine, ye are the branches: He that abideth in me, and I in him, the same bringeth forth much fruit: for without me ye can do nothing.']
  ];
  // "YYYY-MM-DD" -> the same verse all day, a different one each day.
  function forDate(date) {
    var p = date.split('-').map(Number);
    var day = Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
    var v = V[((day % V.length) + V.length) % V.length];
    return { ref: v[0], text: v[1] };
  }
  return { list: V, forDate: forDate, translation: 'King James Version' };
});
