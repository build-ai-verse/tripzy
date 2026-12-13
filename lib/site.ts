/** Public site details used for SEO metadata, sitemap, robots and structured data. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://tripzy.build-ai-verse.com").replace(/\/+$/, "");
export const SITE_NAME = "Tripzy";
export const PUBLISHER = "Thakur Ventures";
export const SITE_TITLE = "Tripzy: Travel Route Video Maker with 3D Globe Map Animation";
export const SITE_DESCRIPTION =
  "Free travel map video maker. Add your stops, pick plane, train, car, bike or boat, and export an animated 3D globe route video with music for Reels, TikTok, Shorts and YouTube. No sign-up, made in your browser.";
export const SITE_KEYWORDS = [
  "travel route video maker",
  "travel map animation",
  "animated travel map",
  "3D globe travel video",
  "trip route animation",
  "flight path animation",
  "road trip map video",
  "travel reel maker",
  "map video for Instagram Reels",
  "TikTok travel map",
  "free travel video maker",
];

export const FAQ: { q: string; a: string }[] = [
  { q: "Is Tripzy free?", a: "Yes. Tripzy is free to use with no sign-up and no watermark on your exported video." },
  { q: "How do I make an animated travel map video?", a: "Search and add your stops, pick a ride for each leg (plane, train, car, bike, boat or walking), choose a map style and soundtrack, then press Export to get an MP4." },
  { q: "Which video formats and sizes can I export?", a: "Tripzy exports MP4 video in vertical 9:16 for Reels, TikTok and Shorts, as well as square and widescreen sizes for posts and YouTube." },
  { q: "Do car and bike routes follow real roads?", a: "Yes. Road legs follow real road routes, and you can draw your own path on the map for any leg. Flights follow great-circle arcs across the 3D globe." },
  { q: "Is my trip uploaded anywhere?", a: "No. Trips are saved in your browser and videos are rendered on your device. You choose when to share a trip with a link." },
];
