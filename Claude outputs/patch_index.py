import pathlib, sys
p = pathlib.Path(sys.argv[1])
s = p.read_text()
old_imports = """import manualDemo from '../assets/studio-manual.gif';
import manualPoster from '../assets/studio-manual-poster.webp?url';"""
new_imports = """import manualDemoMp4 from '../assets/studio-manual.mp4?url';
import manualDemoWebm from '../assets/studio-manual.webm?url';
import manualPoster from '../assets/studio-manual-poster.webp?url';"""
assert old_imports in s
s = s.replace(old_imports, new_imports)
start = s.index('<section class="manual-studio section"')
end = s.index('</section>', start) + len('</section>')
new_section = """<section class="manual-studio section" aria-labelledby="manual-studio-title">
      <div class="section-heading manual-studio-copy">
        <p class="eyebrow" data-reveal><i></i>No agent required</p>
        <h2 id="manual-studio-title">Rather drag the boxes yourself? <em>Fair enough.</em></h2>
        <p>Studio is the same engine with a mouse attached. Pick up a service, drop it somewhere else, and the arrows find their own way around. Same AWS-style rules, no prompt, no tokens.</p>
        <ul class="manual-studio-points">
          <li>Runs in your browser or locally with <code>dumbdiagrams studio</code></li>
          <li>Saves plain <code>.dgm</code> files you can commit</li>
          <li>Nothing is uploaded, ever</li>
        </ul>
        <a class="button" href="https://studio.dumbdiagrams.com" data-studio-link target="_blank" rel="noopener noreferrer">Open Studio <span aria-hidden="true">↗</span></a>
      </div>
      <figure class="manual-studio-demo">
        <div class="manual-studio-frame">
          <video data-manual-demo width="1600" height="956" poster={manualPoster} muted loop playsinline preload="none" aria-label="In Dumb Diagrams Studio, the API Gateway is dragged below the frontend services and its connectors re-route automatically, then it is dragged back.">
            <source src={manualDemoWebm} type="video/webm" />
            <source src={manualDemoMp4} type="video/mp4" />
          </video>
        </div>
        <figcaption>A real Studio session, not a mockup. Drag a service and the routes rebuild when you let go.</figcaption>
      </figure>
      <script>
        // Play only while visible, and never for people who asked for less motion.
        const video = document.querySelector<HTMLVideoElement>('[data-manual-demo]');
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (video && !calm.matches && 'IntersectionObserver' in window) {
          new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) { video.preload = 'auto'; video.play().catch(() => {}); }
            else video.pause();
          }, { threshold: 0.35 }).observe(video);
        }
      </script>
    </section>"""
s = s[:start] + new_section + s[end:]
p.write_text(s)
print("ok")
