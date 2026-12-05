import { Modal } from "../ui/Modal";
import { IconHeart } from "../ui/icons";

export const SUPPORT_URL = "https://ko-fi.com/P5P31WH7UZ";

export function SupportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      title="Support Dumb Diagrams"
      subtitle="Free, local-first, and built by one person."
      onClose={onClose}
      className="support-modal"
      width={560}
    >
      <div className="support-content">
        <div className="support-hero">
          <span className="support-hero-icon" aria-hidden="true">
            <IconHeart width={28} height={28} />
          </span>
          <p>
            Dumb Diagrams is free and open source. A tip helps pay for development, maintenance, and whatever
            questionable idea comes next.
          </p>
          <a
            className="primary-button support-cta"
            href={SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-autofocus
          >
            Leave a tip on Ko-fi <span aria-hidden="true">↗</span>
          </a>
        </div>
        <section className="support-creator" aria-labelledby="support-creator-name">
          <img className="support-avatar" src="./creator.jpg" alt="Alex Sadowski" width="72" height="72" />
          <div className="support-creator-body">
            <h3 id="support-creator-name">Alex Sadowski</h3>
            <p className="support-creator-role">Creator of Dumb Diagrams · Software engineer</p>
            <p>
              I&apos;m a software engineer with many years of experience, mostly backend (Go, Rust, Node) and with a bad
              habit of wandering into the frontend. I&apos;ve built APIs and backend services for several Fortune 150
              companies, developed trading infrastructure at a fintech startup that raised over $60 million in venture
              capital, and shipped software for one of the world&apos;s largest gaming platforms.
            </p>
            <p>
              I made Dumb Diagrams for coding agents and for humans who&apos;ve dragged enough boxes for one lifetime:
              describe the architecture in plain English, keep it as code, edit it locally.
            </p>
          </div>
        </section>
      </div>
    </Modal>
  );
}
