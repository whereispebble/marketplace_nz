import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { FiChevronDown, FiMail } from 'react-icons/fi'
import Footer from '../components/Footer'
import Navbar from '../components/Navbar'
import SupportContactForm from '../components/SupportContactForm'

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim()
const configuredEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim()
const supportEmail = /^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(configuredEmail || '')
  ? configuredEmail
  : 'hello@swapy.co.nz'

const topics = [
  {
    question: 'I cannot sign in',
    answer: 'Request a fresh password reset link and check your spam folder. If the email never arrives, contact support with the address you used to sign up.',
    link: '/forgot-password',
    linkText: 'Reset your password',
  },
  {
    question: 'Why is my listing not showing?',
    answer: 'Open your listings from your profile. Check whether the vehicle is still a draft or paused, then complete the required details, add a photo and choose a New Zealand location before publishing.',
  },
  {
    question: 'How do I buy a vehicle safely?',
    answer: 'Keep early conversations in RoadMarket. View the vehicle in person, check the seller has the right to sell it, and consider an independent inspection before paying. Avoid advance payments to a seller you have not met.',
  },
  {
    question: 'How do I report a listing or a user?',
    answer: 'Sign in and choose Report listing or Report user from the relevant page. If you cannot sign in, contact us below with a link to the listing or profile.',
  },
]

export default function Help() {
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#contact') document.getElementById('contact')?.scrollIntoView()
  }, [hash])

  return (
    <div className="app-shell">
      <Navbar compact />
      <main className="container page-section support-shell">
        <header className="support-intro">
          <h1 className="page-title">RoadMarket help centre</h1>
          <p className="section-subtitle">Get help with your account, listings or a vehicle you are looking at.</p>
        </header>

        <section className="support-topics" aria-label="Common questions">
          {topics.map(topic => (
            <details className="panel support-topic" key={topic.question}>
              <summary>{topic.question}<FiChevronDown aria-hidden="true" /></summary>
              <div>
                <p>{topic.answer}</p>
                {topic.link && <Link to={topic.link}>{topic.linkText}</Link>}
              </div>
            </details>
          ))}
        </section>

        <section className="panel panel-pad support-contact" id="contact" aria-labelledby="contact-title">
          <h2 className="section-title" id="contact-title">Contact support</h2>
          <p className="section-subtitle">You can contact us without an account. Include a listing link if it helps, and keep passwords and payment details out of your message.</p>
          {siteKey && (
            <>
              <p className="section-subtitle">We use your contact details to respond by email. <Link to="/privacy">Privacy policy</Link>.</p>
              <SupportContactForm siteKey={siteKey} />
            </>
          )}
          <a className="btn btn-secondary" href={`mailto:${supportEmail}`}>
            <FiMail aria-hidden="true" /> Email support
          </a>
        </section>
      </main>
      <Footer />
    </div>
  )
}
