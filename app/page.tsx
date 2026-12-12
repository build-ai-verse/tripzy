import Studio from "@/components/Studio";
import { MUSIC } from "@/lib/music";
import { ModeIcon } from "@/components/Icons";
import { FAQ, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

const MARQUEE = ["🗼 Paris", "🍜 Tokyo", "🏖️ Bali", "🌉 San Francisco", "🕌 Istanbul", "🏔️ Patagonia", "🍕 Naples", "🌴 Goa", "🎡 London", "🛶 Ha Long Bay", "🌵 Joshua Tree", "🍣 Osaka", "🏝️ Maldives", "🎭 Rio"];

const FEATURES: { title: string; body: string; emoji: string; className: string }[] = [
  { title: "Real 3D globe", body: "Start in space, dive to your first stop. Tilted chase cam, real terrain and sky, all live in the browser.", emoji: "🌍", className: "md:col-span-2 md:row-span-2 bg-[radial-gradient(circle_at_70%_20%,rgb(61_223_192/0.25),transparent_60%)]" },
  { title: "Rides that look real", body: "Planes climb and cast shadows. Trains pull carriages. Cars, bikes, boats, walkers: pick a colour.", emoji: "🚄", className: "" },
  { title: `${MUSIC.length} bangers built in`, body: "Energetic, upbeat or chill songs, or bring your own. Mixed with fades and whooshes.", emoji: "🎧", className: "bg-[radial-gradient(circle_at_80%_0%,rgb(255_61_154/0.22),transparent_60%)]" },
  { title: "Splash banners", body: "Postcard, bold or ticket intros, stop banners, emoji confetti and an end card with your stats.", emoji: "🎉", className: "" },
  { title: "Private by design", body: "No account, no upload. Trips live in your browser; videos render on your device.", emoji: "🔒", className: "" },
  { title: "Share with a link", body: "The whole trip fits in the URL. Friends open it, remix it, export their own.", emoji: "🔗", className: "md:col-span-4 bg-[radial-gradient(circle_at_10%_100%,rgb(255_201_74/0.18),transparent_60%)]" },
];

const STEPS = [
  { n: "01", title: "Drop your stops", body: "Search any city, airport or beach. Add dates and an emoji for each one." },
  { n: "02", title: "Pick the vibe", body: "Choose the ride for each leg, a map style, a soundtrack and banners." },
  { n: "03", title: "Export & post", body: "Get an MP4 for Reels, TikTok, Shorts or YouTube in a minute or two." },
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
    },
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

      <main className="relative">
        {/* marquee */}
        <div className="overflow-hidden border-y border-line bg-surface/60 py-4" aria-hidden>
          <div className="flex w-max animate-marquee gap-10 whitespace-nowrap font-display text-2xl font-bold text-muted">
            {[...MARQUEE, ...MARQUEE].map((m, i) => <span key={i}>{m}</span>)}
          </div>
        </div>

        {/* features */}
        <section id="features" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-24 sm:px-6">
          <div className="mb-12 flex flex-col gap-3">
            <span className="chip w-fit">✨ What you get</span>
            <h2 className="max-w-2xl text-4xl font-extrabold tracking-tight sm:text-5xl">Main-character energy for every trip.</h2>
          </div>
          <div className="grid auto-rows-[minmax(200px,auto)] gap-4 md:grid-cols-4">
            {FEATURES.map((f, i) => (
              <article key={f.title} className={`group relative flex flex-col justify-end gap-2 overflow-hidden rounded-[28px] border border-line bg-surface p-6 transition duration-300 ease-spring hover:-translate-y-1 hover:border-line-strong ${f.className}`}>
                <span className={`absolute transition duration-500 group-hover:rotate-12 group-hover:scale-110 ${i === 0 ? "right-6 top-6 text-[140px] leading-none drop-shadow-[0_0_40px_rgb(61_223_192/0.5)] [animation:bob_6s_ease-in-out_infinite]" : "right-5 top-5 text-5xl"}`} aria-hidden>{f.emoji}</span>
                <h3 className="text-2xl font-extrabold tracking-tight">{f.title}</h3>
                <p className="max-w-md leading-relaxed text-muted">{f.body}</p>
              </article>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-2 text-muted">
            {(["plane", "train", "car", "bike", "boat", "walk"] as const).map((m) => (
              <span key={m} className="chip capitalize"><ModeIcon mode={m} size={16} /> {m}</span>
            ))}
          </div>
        </section>

        {/* how it works */}
        <section id="how" className="scroll-mt-24 border-y border-line bg-surface/40">
          <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6">
            <div className="mb-12 flex flex-col gap-3">
              <span className="chip w-fit">⚡ How it works</span>
              <h2 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Three taps to a travel reel.</h2>
            </div>
            <ol className="grid gap-4 md:grid-cols-3">
              {STEPS.map((s) => (
                <li key={s.n} className="flex flex-col gap-3 rounded-[28px] border border-line bg-surface p-6 [perspective:800px]">
                  <span className="bg-gradient-to-br from-brand to-sun bg-clip-text font-display text-6xl font-extrabold text-transparent">{s.n}</span>
                  <h3 className="text-xl font-extrabold">{s.title}</h3>
                  <p className="leading-relaxed text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
            <a href="#studio" className="btn btn-primary btn-lg mt-10">Start your trip →</a>
          </div>
        </section>

        {/* faq */}
        <section id="faq" className="mx-auto max-w-7xl scroll-mt-24 px-4 pt-24 sm:px-6">
          <div className="mb-10 flex flex-col gap-3">
            <span className="chip w-fit">❓ FAQ</span>
            <h2 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Travel map videos, answered.</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {FAQ.map((f) => (
              <details key={f.q} className="group rounded-[24px] border border-line bg-surface p-5 open:border-line-strong">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-bold">
                  <h3>{f.q}</h3>
                  <span aria-hidden className="text-muted transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* call to action */}
        <section id="start" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-24 sm:px-6">
          <div className="relative overflow-hidden rounded-[36px] border border-line-strong bg-surface p-8 sm:p-12">
            <div aria-hidden className="absolute -right-24 -top-24 size-80 rounded-full bg-brand/20 blur-3xl" />
            <div className="relative flex flex-col gap-5">
              <span className="chip w-fit">💚 Free to use</span>
              <h2 className="max-w-2xl text-4xl font-extrabold tracking-tight sm:text-5xl">No sign-up. No watermark. No waiting.</h2>
              <p className="max-w-2xl text-lg leading-relaxed text-muted">Your trips stay on your device and your video is made right here in the browser. Plan it, style it, export it.</p>
              <div className="flex flex-wrap gap-3 pt-2">
                <a href="#studio" className="btn btn-sun btn-lg">Make a video</a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line px-4 pb-28 pt-10 text-sm text-muted sm:px-6 lg:pb-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <p className="font-display text-lg font-extrabold text-fg">Tripzy</p>
          <p className="max-w-xl text-xs leading-relaxed">Tripzy is a free travel route video maker: animate your trip on a 3D globe map and export a video for Reels, TikTok, Shorts or YouTube.</p>
          <p className="max-w-3xl text-xs leading-relaxed">Map data © OpenStreetMap contributors · © OpenMapTiles</p>
        </div>
      </footer>
    </>
  );
}
