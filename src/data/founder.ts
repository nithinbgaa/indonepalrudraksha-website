// "Founder's Word" section: the founder's bio and his photo carousel.
// All 17 photos are shown (Rado, 2026-11-14). `review` records the lawyer review group from the
// Project's CONTENT-NOTES.md (A: PM/President/VP/Governor, B: politicians, C: film celebrities,
// D: lowest risk). To hide a photo, set `published: false`; to add one, put the image in
// photos/founder/, run `npm run images -- <content folder>` and add an entry here.

export interface FounderSlide {
  id: string; // file name in public/images/founder/<id>.webp
  caption: string; // shown under the photo and as its alt text
  // Who is in the photo. Since 2026-12-07 (founder's request) captions name them ("With <person>"); from
  // 2026-11-23 to then they read "At a public event" for ad review. Ads themselves must not use these photos
  // or names, and the Prime Minister's name and picture need prior permission for commercial use under the
  // Emblems and Names (Prevention of Improper Use) Act, 1950 (see the Project change log).
  person?: string;
  review: "A" | "B" | "C" | "D";
  published: boolean;
}

export const founderBio = [
  "Dr. Panduranga Rao Garu brings together science, spirituality, mathematics and astrology to guide people towards a better path. Popularly known as “Rudraksha Panduranga Rao”, he has shared his discourses on television channels for over three decades.",
  "He has represented India’s spiritual and scientific traditions on international platforms, and has been honoured with national and international awards, including a special honour from the Government of Malaysia.",
  "For decades he has earned the trust and devotion of people for his wisdom, his spirituality and his selfless service, and he personally guides every horoscope consultation booked here.",
];

export const founderSlides: FounderSlide[] = [
  // Order set by the founder (2026-12-07): Narendra Modi, Manmohan Singh, Pratibha Patil, Chandrababu Naidu,
  // then other national and state leaders, Chinna Jeeyar Swami, the two award photos, and film personalities.
  // Captions stay neutral ("At a public event"); names are kept only in `person`.
  {
    id: "01",
    caption: "With Narendra Modi, Prime Minister of India",
    person: "Narendra Modi, Prime Minister of India",
    review: "A",
    published: true,
  },
  {
    id: "03",
    caption: "With Dr. Manmohan Singh, former Prime Minister of India",
    person: "Dr. Manmohan Singh, former Prime Minister of India",
    review: "A",
    published: true,
  },
  {
    id: "06",
    caption: "With Pratibha Patil, former President of India",
    person: "Pratibha Patil, former President of India",
    review: "A",
    published: true,
  },
  {
    id: "02",
    caption: "With N. Chandrababu Naidu, Chief Minister of Andhra Pradesh",
    person: "N. Chandrababu Naidu, Chief Minister of Andhra Pradesh",
    review: "B",
    published: true,
  },
  {
    id: "11",
    caption: "With Dr. Venkaiah Naidu, former Vice President of India",
    person: "Dr. Venkaiah Naidu, former Vice President of India",
    review: "A",
    published: true,
  },
  {
    id: "15",
    caption: "With K. Rosaiah, former Chief Minister of Andhra Pradesh and former Governor of Tamil Nadu",
    person: "K. Rosaiah, former Chief Minister of Andhra Pradesh and former Governor of Tamil Nadu",
    review: "A",
    published: true,
  },
  {
    id: "04",
    caption: "With Dr. Y.S. Rajasekhara Reddy, former Chief Minister of Andhra Pradesh",
    person: "Dr. Y.S. Rajasekhara Reddy, former Chief Minister of Andhra Pradesh",
    review: "B",
    published: true,
  },
  {
    id: "09",
    caption: "With B.S. Yediyurappa, former Chief Minister of Karnataka",
    person: "B.S. Yediyurappa, former Chief Minister of Karnataka",
    review: "B",
    published: true,
  },
  {
    id: "05",
    caption: "With K.T. Rama Rao, former IT Minister of Telangana",
    person: "K.T. Rama Rao, former IT Minister of Telangana",
    review: "B",
    published: true,
  },
  {
    id: "16",
    caption: "With G. Kishan Reddy, Union Minister of Mines",
    person: "G. Kishan Reddy, Union Minister of Mines",
    review: "B",
    published: true,
  },
  { id: "17", caption: "With Chinna Jeeyar Swami", person: "Chinna Jeeyar Swami", review: "D", published: true },
  { id: "07", caption: "At the Best Rudraksha Organisation award ceremony", review: "D", published: true },
  { id: "13", caption: "At an award ceremony with delegates in Dubai", review: "D", published: true },
  {
    id: "14",
    caption: "With actress Priyanka Chopra",
    person: "actress Priyanka Chopra",
    review: "C",
    published: true,
  },
  { id: "08", caption: "With actress Tamannaah", person: "actress Tamannaah", review: "C", published: true },
  { id: "10", caption: "With actress Kajal", person: "actress Kajal", review: "C", published: true },
  { id: "12", caption: "With actor Abhay Deol", person: "actor Abhay Deol", review: "C", published: true },
];

export const publishedFounderSlides = founderSlides.filter((s) => s.published);
