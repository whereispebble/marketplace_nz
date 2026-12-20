const BUYER_SUGGESTIONS = [
  { label: 'Availability', text: 'Hi, is this vehicle still available?' },
  { label: 'Book a viewing', text: 'Hi, when would be a good time to come and see the vehicle?' },
  { label: 'WOF & service history', text: 'Hi, could you tell me when the WOF expires and whether the service history is available?' },
]

const SELLER_SUGGESTIONS = [
  { label: 'Arrange a viewing', text: 'Hi, thanks for your interest. What day and time would suit you for a viewing?' },
  { label: 'Vehicle details', text: 'Hi, happy to help. Is there anything in particular you’d like to know about the vehicle?' },
  { label: 'Follow up', text: 'Hi, just checking in. Are you still interested in the vehicle?' },
]

const FOLLOW_UP_SUGGESTIONS = [
  { label: 'Say thanks', text: 'Thanks for letting me know.' },
  { label: 'Ask a question', text: 'Hi, I had a quick follow-up question. Do you have a moment?' },
  { label: 'Reply later', text: 'Thanks for your message. I’ll get back to you soon.' },
]

export default function MessageSuggestions({ isSeller, isClosed, onChoose }) {
  const suggestions = isClosed ? FOLLOW_UP_SUGGESTIONS : isSeller ? SELLER_SUGGESTIONS : BUYER_SUGGESTIONS

  return (
    <div className="chat-suggestions" role="group" aria-label="Suggested messages">
      <span className="chat-suggestions-label">Suggested messages</span>
      {suggestions.map(({ label, text }) => (
        <button key={label} type="button" className="chip" onClick={() => onChoose(text)}>{label}</button>
      ))}
    </div>
  )
}
