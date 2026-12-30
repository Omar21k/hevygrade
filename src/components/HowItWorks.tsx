import { PROGRESSION_WINDOW_DAYS } from "@/scoring";

export function KeyHandlingCopy() {
  return (
    <p className="text-[14px] leading-[22px] text-ink-2">
      Your key is sent once to this app&apos;s server, which uses it to read your routines and workout history from
      Hevy. The key is not saved in your browser or on the server. Your routines, workout count, and the last{" "}
      {PROGRESSION_WINDOW_DAYS / 7} weeks of logged sets are kept in this browser tab&apos;s session storage and are
      cleared when you close the tab.
    </p>
  );
}

export function PhotoHandlingCopy() {
  return (
    <p className="text-[14px] leading-[22px] text-ink-2">
      Photos stay on this device until you choose <strong className="font-medium text-ink">Continue with photos</strong>.
      They are then sent to this app&apos;s server, which forwards them to Anthropic&apos;s Claude API for a visual
      estimate of muscle development, and returns the result. Hevygrade doesn&apos;t save the photos. Only the estimate
      is kept, in this browser tab&apos;s session storage, until you close the tab. Anthropic handles the images under its
      API data policies. With or without photos, a one-page summary of your logged training (routine and exercise names,
      sets, trends and scores, not your name or Hevy key) also goes to Claude, which reviews the suggested changes.
    </p>
  );
}

export function HowItWorksContent() {
  return (
    <div className="flex flex-col gap-5 text-[15px] leading-[24px] text-ink-2">
      <p>
        Hevygrade reads your logged Hevy workouts and explains three things. Optional photos add context about which
        muscles to prioritize. Fixed rules do the counting and draft the changes, then Claude reviews that draft for you.
      </p>
      <dl className="flex flex-col gap-4">
        <div>
          <dt className="font-medium text-ink">Coverage</dt>
          <dd>How well the sets you log cover the muscles you want to prioritize, plus how balanced you look if you add photos.</dd>
        </div>
        <div>
          <dt className="font-medium text-ink">Growth</dt>
          <dd>
            Whether your training shows signals that support progression: enough weekly work, frequency, direct
            exercises, and strength trends in logged sets. It is not proof of physical growth.
          </dd>
        </div>
        <div>
          <dt className="font-medium text-ink">Recovery</dt>
          <dd>
            An estimate from your weekly sets, which days sit next to each other, and how much each exercise tires each
            muscle. It is not a medical or readiness measurement.
          </dd>
        </div>
      </dl>
      <div className="flex flex-col gap-2">
        <h3 className="font-medium text-ink">Your API key</h3>
        <KeyHandlingCopy />
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="font-medium text-ink">Photos</h3>
        <PhotoHandlingCopy />
      </div>
    </div>
  );
}
