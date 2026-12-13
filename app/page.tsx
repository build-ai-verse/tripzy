import Studio from "@/components/Studio";
import { MUSIC } from "@/lib/music";
import { ModeIcon } from "@/components/Icons";
import { FAQ, PUBLISHER, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

const FEATURES: { title: string; body: string }[] = [
  { title: "A real 3D globe", body: "Begin in orbit and descend to your first stop, with real terrain and sky." },
  { title: "Every way you travelled", body: "Plane, train, car, bike, boat or on foot. Roads follow real roads." },
  { title: `${MUSIC.length} songs included`, body: "Pick a mood, or use your own track. Fades are handled for you." },
  { title: "Titles that set the scene", body: "An opening title, a name card at each stop and a closing summary." },
  { title: "Private by design", body: "No account and no upload. Your trips and videos stay on this device." },
  { title: "Share with a link", body: "The whole trip fits in one link. Friends can open it and make their own." },
];

const STEPS = [
  { title: "Add your stops", body: "Search any city, airport or beach." },
  { title: "Choose a look", body: "Pick a style and a song, or keep the defaults." },
  { title: "Export", body: "Get an MP4 for Reels, TikTok, Shorts or YouTube." },
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      inLanguage: "en",
      publisher: { "@id": `${SITE_URL}/#publisher` },
    },
    { "@type": "Organization", "@id": `${SITE_URL}/#publisher`, name: PUBLISHER },
    {
      "@type": "WebApplication",
      "@id": `${SITE_URL}/#app`,
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      applicationCategory: "MultimediaApplication",
      applicationSubCategory: "Travel video maker",
      operatingSystem: "Any (web browser)",
      browserRequirements: "Requires a modern browser with WebGL",
      image: `${SITE_URL}/opengraph-image`,
      publisher: { "@id": `${SITE_URL}/#publisher` },
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      featureList: [
        "Animated 3D globe travel route videos",
        "Plane, train, car, bike, boat and walking legs",
        "Real road routes and custom drawn paths",
        "Built-in music and custom soundtracks",
        "MP4 export for Reels, TikTok, Shorts and YouTube",
        "Share trips with a link",
      ],
    },
    {
      "@type": "FAQPage",
      "@id": `${SITE_URL}/#faq`,
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ],
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }} />
      <Studio />

      <main>
        {/* features */}
        <section id="features" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-28 sm:px-6">
          <p className="text-sm font-semibold text-brand">Features</p>
          <h2 className="mt-3 max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">Everything a trip video needs. Nothing it doesn&apos;t.</h2>
          <div className="mt-16 grid gap-x-12 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="border-t border-line pt-6">
                <h3 className="text-lg font-semibold">{f.title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{f.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-14 flex flex-wrap items-center gap-6 text-muted" aria-label="Ways to travel">
            {(["plane", "train", "car", "bike", "boat", "walk"] as const).map((m) => (
              <span key={m} className="flex items-center gap-2 text-sm capitalize"><ModeIcon mode={m} size={18} /> {m}</span>
            ))}
          </div>
        </section>

        {/* how it works */}
        <section id="how" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-28 sm:px-6">
          <p className="text-sm font-semibold text-brand">How it works</p>
          <h2 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">Three steps. About a minute.</h2>
          <ol className="mt-16 grid gap-12 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t border-line pt-6">
                <span className="text-sm font-semibold tabular-nums text-muted">Step {i + 1}</span>
                <h3 className="mt-2 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* faq */}
        <section id="faq" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-28 sm:px-6">
          <h2 className="text-4xl font-bold tracking-tight sm:text-5xl">Questions</h2>
          <div className="mt-12 max-w-3xl border-b border-line">
            {FAQ.map((f) => (
              <details key={f.q} className="group border-t border-line">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-medium [&::-webkit-details-marker]:hidden">
                  <h3 className="font-sans text-lg font-medium tracking-normal">{f.q}</h3>
                  <span aria-hidden className="text-2xl font-light leading-none text-muted transition duration-300 group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-2xl pb-6 leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* call to action */}
        <section id="start" className="mx-auto max-w-3xl scroll-mt-24 px-6 pb-32 pt-8 text-center">
          <h2 className="text-4xl font-bold tracking-tight sm:text-5xl">Free. No sign-up. No watermark.</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-muted">Your video is made right here in your browser.</p>
          <a href="#studio" className="btn btn-primary btn-lg mt-10">Make your video</a>
        </section>
      </main>

      <footer className="border-t border-line px-4 pb-28 pt-8 text-xs sm:px-6 text-muted lg:pb-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {SITE_NAME}. Powered by <span className="text-fg">{PUBLISHER}</span>.</p>
          <p>Map data © OpenStreetMap contributors · © OpenMapTiles</p>
        </div>
      </footer>
    </>
  );
}
