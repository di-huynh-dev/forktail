import { useRef } from "react";
import { Page } from "../components/page";
import type { Site } from "../lib/site";
import { Extras, Fit, YourData } from "../sections/details";
import { Download } from "../sections/download";
import { Features } from "../sections/features";
import { Hero } from "../sections/hero";
import { OpenSource } from "../sections/open-source";
import { Questions } from "../sections/questions";
import { Start } from "../sections/start";
import { Tour } from "../sections/tour";
import { Trouble } from "../sections/trouble";

export function Home({ site }: { site: Site }) {
  const tour = useRef<HTMLVideoElement>(null);
  const watchTour = () => void tour.current?.play().catch(() => undefined);
  return (
    <Page site={site}>
      <Hero onWatch={watchTour} />
      <Tour video={tour} onWatch={watchTour} />
      <Features />
      <Trouble />
      <Extras />
      <YourData />
      <Fit />
      <Download />
      <Start />
      <OpenSource />
      <Questions />
    </Page>
  );
}
