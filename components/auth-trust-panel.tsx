"use client";

interface AuthTrustPanelProps {
  subtitle?: string;
}

// Shared left-hand brand panel matching /login (5-col #0B4F4A trust panel).
export function AuthTrustPanel({ subtitle }: AuthTrustPanelProps) {
  return (
    <aside className="hidden lg:flex lg:col-span-5 bg-[#0B4F4A] text-white p-8 lg:p-12 xl:p-14 flex-col justify-between min-h-[300px] lg:min-h-[100dvh]">
      <div>
        <div className="inline-flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center">
            <svg
              className="w-4 h-4 text-teal-200"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 5v14M5 12h14"
              />
            </svg>
          </div>
          <span className="font-display font-bold text-lg tracking-tight">
            MediLog
          </span>
        </div>

        <h1 className="font-display font-bold text-3xl xl:text-[40px] leading-[1.15] tracking-tight mt-10">
          Your family&rsquo;s health history,
          <br />
          ready in 10 seconds.
        </h1>

        <p className="text-teal-100/85 text-sm xl:text-[15px] leading-relaxed mt-5 max-w-md">
          {subtitle ||
            "Snap any prescription or lab report—or forward it on Telegram. We organise medicines, vitals, and trends into a calm, doctor-ready timeline."}
        </p>

        <ul className="mt-9 space-y-4">
          {[
            {
              title: "Zero pharmacy or ad clutter",
              desc: "Purely a patient-owned vault. No ads, no data selling.",
            },
            {
              title: "Human-verified AI extraction",
              desc: "Low-confidence fields are flagged before anything is saved.",
            },
            {
              title: "DPDP Act 2023 controls",
              desc: "Purpose-bound consent & one-click permanent record erasure.",
            },
          ].map((item) => (
            <li key={item.title} className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-teal-400/20 text-teal-200 flex items-center justify-center text-[11px] mt-0.5 shrink-0">
                ✓
              </span>
              <div>
                <p className="text-sm font-semibold text-white">{item.title}</p>
                <p className="text-xs text-teal-100/70 mt-0.5">{item.desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="pt-8 mt-8 border-t border-white/10 flex items-center justify-between text-xs text-teal-100/70">
        <span>Encrypted storage &amp; signed sessions</span>
        <span className="px-3 py-1 rounded-full bg-white/10 text-teal-100 font-medium">
          India First
        </span>
      </div>
    </aside>
  );
}

export default AuthTrustPanel;
