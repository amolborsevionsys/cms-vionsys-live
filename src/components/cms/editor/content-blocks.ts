/**
 * Ready-made content sections (FAQ, stats, call to action, testimonial, info box, key takeaways), stored as
 * raw HTML blocks. Offered in the rich-text "/" menu and in the case-study builder's Add menu.
 */
export const CONTENT_BLOCKS: Record<string, string> = {
  faq: `<div class="faq-block my-6 p-6 bg-slate-50 border border-slate-200 rounded-xl">
  <h4 class="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4">Frequently Asked Questions</h4>
  <div class="space-y-4">
    <div>
      <p class="font-semibold text-slate-800">Q: Add your question here?</p>
      <p class="text-slate-600 mt-1">A: Add your detailed answer here. This will automatically generate Google FAQ schema.</p>
    </div>
  </div>
</div>`,
  stats: `<div class="stats-block my-6 grid grid-cols-2 md:grid-cols-3 gap-6 p-6 bg-indigo-50/30 border border-indigo-100 rounded-xl text-center">
  <div>
    <span class="text-3xl font-extrabold text-indigo-600 block">+150%</span>
    <span class="text-xs text-slate-500 font-medium mt-1">Lead Conversion</span>
  </div>
  <div>
    <span class="text-3xl font-extrabold text-indigo-600 block">10x</span>
    <span class="text-xs text-slate-500 font-medium mt-1">ROI Growth</span>
  </div>
</div>`,
  cta: `<div class="cta-block my-6 p-8 bg-indigo-600 text-white rounded-xl text-center">
  <h3 class="text-xl font-bold mb-2">Ready to transform your development cycle?</h3>
  <p class="text-indigo-100 text-sm mb-6 max-w-lg mx-auto">Get in touch with our tech architects to design a customized roadmap for your enterprise scaling.</p>
  <a href="https://vionsys.com/contact" class="inline-block px-5 py-2.5 bg-white text-indigo-600 font-bold rounded-lg text-xs hover:bg-slate-50 transition-colors shadow-sm">Talk to our Experts</a>
</div>`,
  testimonial: `<div class="testimonial-block my-6 p-6 border-l-4 border-indigo-500 bg-slate-50 rounded-r-xl">
  <p class="italic text-slate-700">"Vionsys delivered the application three weeks ahead of schedule. The code cleanliness and scalability is exceptional."</p>
  <div class="mt-4 flex items-center gap-3">
    <div>
      <p class="font-bold text-xs text-slate-800">Jane Smith</p>
      <p class="text-[10px] text-slate-400">VP Engineering, SaaS Solutions</p>
    </div>
  </div>
</div>`,
  callout: `<div class="callout-block my-6 p-4 border border-blue-200 bg-blue-50/30 text-blue-900 rounded-xl text-xs flex gap-2">
  <span class="font-bold">Info:</span>
  <p>Please note that this case study reflects a client project governed under strict NDA. Key metrics are verified by the board.</p>
</div>`,
  key_takeaways: `<div class="key-takeaways my-6 p-6 border border-emerald-200 bg-emerald-50/20 rounded-xl">
  <h4 class="font-bold text-emerald-800 text-sm mb-3">Key Takeaways</h4>
  <ul class="list-disc pl-5 space-y-1 text-slate-600 text-xs">
    <li>Transition to Next.js App Router reduced page load times by 40%.</li>
    <li>Prisma connection pooling avoided cold-start latency issues.</li>
  </ul>
</div>`,
};
