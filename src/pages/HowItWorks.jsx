/**
 * Pagina "Como funciona".
 * Pasos para comprar y vender, preguntas frecuentes y acceso al soporte.
 */

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowRight, FiCheck, FiChevronDown, FiMail, FiSearch, FiShield, FiTag, FiTruck } from 'react-icons/fi'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
const howItWorksBackground = '/branding/swapy-community-banner.webp'

const BUYER_STEPS = [
  {
    icon: <FiSearch />,
    title: 'Search with real filters',
    body: 'Filter by make, model, year, transmission, price, mileage, region and the equipment that matters for freedom camping.',
  },
  {
    icon: <FiShield />,
    title: 'Check before you travel',
    body: 'Every listing shows WOF status, self-contained certification, odometer and how long the vehicle has been on the market.',
  },
  {
    icon: <FiTag />,
    title: 'Message and make an offer',
    body: 'Talk to the seller inside RoadMarket and send an offer. Nothing is committed until you both agree on a price.',
  },
]

const SELLER_STEPS = [
  {
    icon: <FiTruck />,
    title: 'List in a few minutes',
    body: 'Add photos, the NZ details buyers ask for and a city so your vehicle shows on the map.',
  },
  {
    icon: <FiMail />,
    title: 'Answer real buyers',
    body: 'Offers and questions arrive in one inbox, so you are not chasing conversations across three different apps.',
  },
  {
    icon: <FiCheck />,
    title: 'Close the sale',
    body: 'Agree a price, arrange the handover and mark the listing as sold when you are done.',
  },
]

const FAQS = [
  {
    question: 'What does self-contained mean in New Zealand?',
    answer: 'A self-contained vehicle carries its own water and waste for at least three days without needing a dump station. Certified vehicles can stay overnight in many council areas where other vehicles cannot. Certification rules changed in recent years, so always check the certificate date and what standard it was issued under before you buy.',
  },
  {
    question: 'Does RoadMarket check the vehicles?',
    answer: 'No. RoadMarket is a marketplace: sellers write their own listings and are responsible for what they publish. Always view the vehicle in person, ask for the WOF and service history, and consider a pre-purchase inspection before paying.',
  },
  {
    question: 'How much does it cost to list a vehicle?',
    answer: 'Listing is free while RoadMarket is in its early stage. Pricing will be announced here before anything changes, and any listing published before that keeps its original terms.',
  },
  {
    question: 'How do payments work?',
    answer: 'Buyer and seller arrange payment directly between themselves. RoadMarket does not hold funds. Never pay a deposit for a vehicle you have not seen, and be wary of anyone who refuses to meet in person.',
  },
  {
    question: 'Can I sell from overseas or before I arrive in NZ?',
    answer: 'You can create the listing at any time, but the vehicle needs a New Zealand city so buyers can find it on the map and arrange a viewing.',
  },
  {
    question: 'What happens to my listing when the vehicle sells?',
    answer: 'Mark it as sold from your profile. It stops appearing in search results but stays in your history, so you keep the record of the sale.',
  },
]

export default function HowItWorks() {
  const [openFaq, setOpenFaq] = useState(null)

  return (
    <div className="app-shell photo-shell how-shell">
      <div className="photo-background" style={{ backgroundImage: `url(${howItWorksBackground})` }} aria-hidden="true" />

      <Navbar compact />

      <main className="container page-section">
        <header className="how-hero">
          <h1 className="page-title">The marketplace everyone was waiting for.</h1>
          <p className="section-subtitle">
            RoadMarket is a New Zealand marketplace for cars, campervans, motorhomes and van conversions. It exists because buying
            a vehicle as a backpacker usually means trawling through Facebook groups, hostel noticeboards and listings that
            never mention whether the vehicle is certified self-contained. We put the details that actually decide a
            purchase in the same place: WOF, certification, odometer, berths, belts and where the vehicle is right now.
          </p>
        </header>

        <section className="how-section">
          <h2 className="section-title">If you are buying</h2>
          <div className="how-grid">
            {BUYER_STEPS.map(step => (
              <article className="how-card panel panel-pad" key={step.title}>
                <span className="how-card-icon">{step.icon}</span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            ))}
          </div>
          <Link className="btn how-action" to="/">
            Browse vehicles
            <FiArrowRight />
          </Link>
        </section>

        <section className="how-section">
          <h2 className="section-title">If you are selling</h2>
          <div className="how-grid">
            {SELLER_STEPS.map(step => (
              <article className="how-card panel panel-pad" key={step.title}>
                <span className="how-card-icon">{step.icon}</span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            ))}
          </div>
          <Link className="btn how-action" to="/new-product">
            List a vehicle
            <FiArrowRight />
          </Link>
        </section>

        <section className="how-section">
          <h2 className="section-title">Frequently asked questions</h2>
          <div className="faq-list">
            {FAQS.map((faq, index) => (
              <div className={`faq-item ${openFaq === index ? 'is-open' : ''}`} key={faq.question}>
                <button
                  className="faq-question"
                  type="button"
                  aria-expanded={openFaq === index}
                  onClick={() => setOpenFaq(current => current === index ? null : index)}
                >
                  <span>{faq.question}</span>
                  <FiChevronDown />
                </button>
                {openFaq === index && <p className="faq-answer">{faq.answer}</p>}
              </div>
            ))}
          </div>
        </section>

        <section className="how-section" id="contact">
          <h2 className="section-title">Need help?</h2>
          <Link className="btn how-action" to="/help#contact">
            Contact support <FiArrowRight aria-hidden="true" />
          </Link>
        </section>
      </main>

      <Footer />
    </div>
  )
}
