/**
 * Mensajes entre comprador y vendedor.
 *
 * Lista de conversaciones a la izquierda y la conversacion abierta a la
 * derecha; en movil se alterna entre las dos. Una conversacion solo la ven sus
 * dos participantes: lo garantizan las politicas RLS de chats y messages.
 */

import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { FiArrowLeft, FiArrowRight, FiCheck, FiFile, FiImage, FiMessageSquare, FiPaperclip, FiSend, FiStar, FiTag, FiX } from 'react-icons/fi'
import { supabase } from '../services/supabase'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { ConversationSkeleton, InboxSkeleton, MessagesSkeleton, Skeleton } from '../components/Skeletons'
import MessageSuggestions from '../components/MessageSuggestions'
import { loadMockVehicles, saveDevListing } from '../services/devData'
import { isDevSessionActive } from '../services/devAuth'
import { isUuid } from '../services/validation'
import { createAttachmentUrlCache, loadConversationMessages, loadInbox, markConversationMessagesRead, MESSAGES_UPDATED_EVENT, notifyMessagesChanged } from '../services/messaging'
import { VEHICLE_PLACEHOLDER } from '../constants/branding'
import { LISTING_STATUS } from '../constants/listingStatus'

/**
 * Conversaciones de ejemplo a partir de los anuncios de prueba.
 * Solo se usan en desarrollo: en produccion la bandeja arranca vacia hasta que
 * haya conversaciones reales en la base de datos.
 *
 * @returns {Promise<object[]>}
 */
async function buildMockChats() {
  const vehicles = await loadMockVehicles()

  return vehicles.map((vehicle, index) => ({
    id: index + 1,
    sellerId: vehicle.seller?.id,
    otherUserId: vehicle.seller?.id,
    product: vehicle,
    other_user: vehicle.seller?.name || 'Seller',
    last_message: index === 0
      ? 'Is it still available to view this weekend?'
      : 'Hi, I am interested in this listing.',
    last_message_at: `${new Date().toISOString().slice(0, 10)}T10:30:00`,
    unread: index === 0 ? 2 : 0,
  }))
}

const mockDay = new Date().toISOString().slice(0, 10)
const MOCK_MESSAGES = [
  { id: 1, sender_id: 'other', content: 'Hi, is the Hiace still available?', created_at: `${mockDay}T10:28:00`, read_at: `${mockDay}T10:29:00` },
  { id: 2, sender_id: 'me', content: 'Yes, it is. WOF is current and it is certified self-contained.', created_at: `${mockDay}T10:29:00`, read_at: `${mockDay}T10:30:00` },
  { id: 3, sender_id: 'other', content: 'Great. Can I view it in Auckland this weekend?', created_at: `${mockDay}T10:30:00`, read_at: `${mockDay}T10:31:00` },
  { id: 4, sender_id: 'me', content: 'Sure. Saturday morning works, and I can show you the WOF, service history and layout.', created_at: `${mockDay}T10:31:00`, read_at: `${mockDay}T10:32:00` },
  { id: 5, sender_id: 'other', content: 'Perfect, I am interested.', created_at: `${mockDay}T10:32:00`, read_at: `${mockDay}T10:32:00` },
]

function formatPrice(value) {
  return `NZ$${Number(value || 0).toLocaleString('en-NZ')}`
}

function messageDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function messageDayKey(value) {
  const date = messageDate(value)
  if (!date) return ''
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function formatMessageTime(value) {
  const date = messageDate(value)
  return date ? date.toLocaleTimeString('en-NZ', { hour: '2-digit', minute: '2-digit' }) : ''
}

function formatMessageDay(value) {
  const date = messageDate(value)
  if (!date) return ''
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (messageDayKey(date) === messageDayKey(today)) return 'Today'
  if (messageDayKey(date) === messageDayKey(yesterday)) return 'Yesterday'
  return date.toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

export default function Chat() {
  const { chatId } = useParams()
  const [searchParams] = useSearchParams()
  const requestedProductId = searchParams.get('productId')
  const requestedSellerId = searchParams.get('sellerId')
  const inboxKey = JSON.stringify([chatId, requestedProductId, requestedSellerId])

  const [chats, setChats] = useState([])
  const [loadedInboxKey, setLoadedInboxKey] = useState(null)
  const [thread, setThread] = useState(null)
  const [selectedChatId, setSelectedChatId] = useState(null)
  const [mobileChatOpen, setMobileChatOpen] = useState(Boolean(chatId))
  const [messageDrafts, setMessageDrafts] = useState({})
  const [chatError, setChatError] = useState('')
  const [sending, setSending] = useState(false)
  const [attachmentUrls, setAttachmentUrls] = useState({})
  const [attachmentCache] = useState(() => createAttachmentUrlCache(supabase))
  const [messageError, setMessageError] = useState('')
  const [reviewsByChat, setReviewsByChat] = useState({})
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const sendLock = useRef(false)
  const attachmentInputRef = useRef(null)
  const messageInputRef = useRef(null)
  const activeChatRef = useRef(null)
  const [offerAmount, setOfferAmount] = useState('')
  const [offers, setOffers] = useState({})
  const [currentUser, setCurrentUser] = useState(null)
  const messagesRef = useRef(null)
  const chatsLoading = inboxKey !== loadedInboxKey
  const selectedChat = chatsLoading ? null : chats.find(chat => chat.id === selectedChatId) || chats[0] || null
  const activeChatId = selectedChat?.id
  const devMode = isDevSessionActive()
  const currentThread = thread?.chatId === activeChatId ? thread : null
  const messages = currentThread?.messages || (devMode ? MOCK_MESSAGES : [])
  const messagesLoading = !devMode && !currentThread
  const messagesReady = devMode || Array.isArray(currentThread?.messages)
  const chatReviews = reviewsByChat[activeChatId]
  const draft = messageDrafts[activeChatId]
  const newMessage = draft?.content ?? ''
  const attachment = draft?.attachment ?? null
  useEffect(() => { activeChatRef.current = activeChatId }, [activeChatId])
  const selectedOffer = selectedChat ? offers[selectedChat.id] : null
  const offerReady = devMode || selectedOffer !== undefined
  const agreedPrice = selectedOffer?.status === 'accepted' ? selectedOffer.amount : selectedChat?.product?.price
  const sellerUserId = selectedChat?.product?.user_id || selectedChat?.product?.seller_id || selectedChat?.sellerId
  const isSeller = Boolean(currentUser?.id && sellerUserId && String(currentUser.id) === String(sellerUserId))

  useEffect(() => {
    let ignore = false

    async function loadCurrentUser() {
      if (isDevSessionActive()) {
        setCurrentUser(null)
        return
      }
      const { data: { user } } = await supabase.auth.getUser()
      if (!ignore) setCurrentUser(user)
    }

    loadCurrentUser().catch(() => { if (!ignore) setChatError('Could not check your session. Please sign in again.') })
    return () => { ignore = true }
  }, [])

  useEffect(() => {
    let ignore = false
    let timer
    let busy = false
    let readStateChanged = false
    let userId

    function onMessagesUpdated() {
      readStateChanged = true
      refreshInbox()
    }

    async function refreshInbox() {
      if (ignore || busy || !userId || document.visibilityState === 'hidden') return
      busy = true
      readStateChanged = false
      clearTimeout(timer)
      try {
        const next = await loadInbox(supabase, userId)
        if (!ignore && !readStateChanged) setChats(next)
      } catch {
        if (!ignore) setMessageError('The inbox could not refresh. Reconnecting…')
      } finally {
        busy = false
        if (!ignore) timer = setTimeout(refreshInbox, readStateChanged ? 0 : 10000)
      }
    }

    async function loadChats() {
      if (isDevSessionActive()) {
        const mockChats = await buildMockChats()
        if (ignore) return
        setChats(mockChats)
        const requested = requestedProductId
          ? mockChats.find(chat => String(chat.product?.id) === requestedProductId)
          : mockChats.find(chat => String(chat.id) === chatId || String(chat.sellerId) === chatId || String(chat.product?.id) === chatId)
        setSelectedChatId(requested?.id || mockChats[0]?.id || null)
        setMobileChatOpen(Boolean(chatId || requestedProductId))
        setLoadedInboxKey(inboxKey)
        return
      }
      const { data: { user } } = await supabase.auth.getUser()
      if (ignore) return
      if (!user) { setChats([]); setLoadedInboxKey(inboxKey); return }
      let requested = chatId
      if (requestedProductId) {
        if (!isUuid(requestedProductId) || (requestedSellerId && !isUuid(requestedSellerId))) throw new Error('Invalid conversation link.')
        const { data: opened, error } = await supabase.rpc('start_conversation', {
          p_product_id: requestedProductId, p_seller_id: requestedSellerId || null,
        })
        if (error) throw error
        requested = opened.id
      }
      const realChats = await loadInbox(supabase, user.id)
      if (ignore) return
      if (requested && !realChats.some(chat => chat.id === requested)) throw new Error('Conversation unavailable.')
      setChats(realChats)
      setSelectedChatId(requested || realChats[0]?.id || null)
      setMobileChatOpen(Boolean(requested))
      setLoadedInboxKey(inboxKey)
      userId = user.id
      timer = setTimeout(refreshInbox, 10000)
    }

    loadChats().catch(() => {
      if (!ignore) {
        setChats([])
        setLoadedInboxKey(inboxKey)
        setChatError('Could not open conversations. Please reload to try again.')
      }
    })
    window.addEventListener(MESSAGES_UPDATED_EVENT, onMessagesUpdated)
    window.addEventListener('focus', refreshInbox)
    document.addEventListener('visibilitychange', refreshInbox)
    return () => {
      ignore = true
      clearTimeout(timer)
      window.removeEventListener(MESSAGES_UPDATED_EVENT, onMessagesUpdated)
      window.removeEventListener('focus', refreshInbox)
      document.removeEventListener('visibilitychange', refreshInbox)
    }
  }, [chatId, inboxKey, requestedProductId, requestedSellerId])

  useEffect(() => {
    if (!activeChatId || isDevSessionActive() || !currentUser || !isUuid(activeChatId)) return
    let ignore = false
    let busy = false
    let timer
    const conversationIsVisible = () => document.visibilityState !== 'hidden'
      && (!window.matchMedia('(max-width: 640px)').matches || mobileChatOpen)
    async function refreshMessages() {
      try {
        const nextMessages = await loadConversationMessages(supabase, activeChatId)
        if (ignore) return
        setThread({ chatId: activeChatId, messages: nextMessages })
        setMessageError('')
        const unreadIds = conversationIsVisible()
          ? nextMessages.filter(message => message.sender_id !== currentUser.id && !message.read_at).map(message => message.id)
          : []
        const paths = [...new Set(nextMessages.map(message => message.attachment_path).filter(Boolean))]
        const signing = Promise.all(paths.map(async path => {
          try { return [path, await attachmentCache.get(path)] } catch { return [path, null] }
        }))
        if (unreadIds.length) {
          try {
            await markConversationMessagesRead(supabase, activeChatId, currentUser.id, unreadIds)
            if (!ignore) setChats(current => current.map(chat => chat.id === activeChatId
              ? { ...chat, unread: Math.max(0, chat.unread - unreadIds.length) }
              : chat))
          } finally {
            // Recount confirmed reads even when the user has left the conversation.
            notifyMessagesChanged()
          }
        }
        const signed = await signing
        if (!ignore) setAttachmentUrls(Object.fromEntries(signed))
      } catch {
        if (!ignore) {
          setThread(current => current?.chatId === activeChatId ? current : { chatId: activeChatId, messages: null })
          setMessageError('Messages could not refresh. Reconnecting…')
        }
      }
    }

    async function refreshDetails() {
      const [offer, review, sale] = await Promise.allSettled([
        supabase.from('offers').select('*').eq('chat_id', activeChatId).order('created_at', { ascending: false }).limit(1),
        supabase.from('reviews').select('*').eq('chat_id', activeChatId).order('created_at', { ascending: true }),
        supabase.from('chats').select('sold_at').eq('id', activeChatId).single(),
      ])
      if (ignore) return
      if (offer.status === 'fulfilled' && !offer.value.error) {
        setOffers(current => ({ ...current, [activeChatId]: offer.value.data?.[0] || null }))
      }
      if (review.status === 'fulfilled' && !review.value.error) {
        setReviewsByChat(current => ({ ...current, [activeChatId]: review.value.data || [] }))
      }
      if (sale.status === 'fulfilled' && !sale.value.error) {
        setChats(current => current.map(chat => chat.id === activeChatId
          ? { ...chat, sold_at: sale.value.data?.sold_at || null }
          : chat))
      }
    }

    async function refresh() {
      if (ignore || busy || !conversationIsVisible()) return
      busy = true
      clearTimeout(timer)
      try {
        await Promise.all([refreshMessages(), refreshDetails()])
      } finally {
        busy = false
        if (!ignore) timer = setTimeout(refresh, 4000)
      }
    }
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('resize', refresh)
    window.addEventListener(MESSAGES_UPDATED_EVENT, refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      ignore = true
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('resize', refresh)
      window.removeEventListener(MESSAGES_UPDATED_EVENT, refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [activeChatId, currentUser, mobileChatOpen, attachmentCache])

  useEffect(() => {
    if (!messagesRef.current) return
    messagesRef.current.scrollTop = messagesRef.current.scrollHeight
  }, [messages.length, activeChatId])

  function updateDraft(changes) {
    setMessageDrafts(current => ({ ...current, [activeChatId]: { ...current[activeChatId], ...changes } }))
  }

  const handleSend = async () => {
    const content = newMessage.trim()
    if ((!content && !attachment) || content.length > 5000 || !selectedChat || sendLock.current) return
    const targetId = selectedChat.id
    sendLock.current = true
    setSending(true)
    setChatError('')
    try {
      let message
      if (isDevSessionActive()) {
        message = { id: crypto.randomUUID(), sender_id: 'me', content, created_at: new Date().toISOString(), attachment_name: attachment?.name, attachment_type: attachment?.type, attachment_url: attachment ? URL.createObjectURL(attachment) : null }
      } else {
        if (!currentUser || !isUuid(targetId)) throw new Error('Sign in again.')
        let attachmentPath = null
        if (attachment) {
          const extension = attachment.name.includes('.') ? `.${attachment.name.split('.').pop().toLowerCase()}` : ''
          attachmentPath = `${targetId}/${currentUser.id}/${crypto.randomUUID()}${extension}`
          const { error: uploadError } = await supabase.storage.from('chat-attachments').upload(attachmentPath, attachment)
          if (uploadError) throw uploadError
        }
        const messagePayload = { chat_id: targetId, sender_id: currentUser.id, content }
        if (attachment) Object.assign(messagePayload, {
          attachment_path: attachmentPath, attachment_name: attachment.name,
          attachment_type: attachment.type, attachment_size: attachment.size,
        })
        const { data, error } = await supabase.from('messages').insert(messagePayload).select().single()
        if (error) throw error
        message = data
        if (attachmentPath) {
          try {
            const url = await attachmentCache.get(attachmentPath)
            setAttachmentUrls(current => ({ ...current, [attachmentPath]: url }))
          } catch { /* The next message refresh retries the attachment link. */ }
        }
      }
      notifyMessagesChanged()
      if (activeChatRef.current === targetId) {
        setThread(current => {
          const previous = current?.chatId === targetId ? current.messages || [] : devMode ? MOCK_MESSAGES : []
          if (previous.some(item => item.id === message.id)) return current
          return { chatId: targetId, messages: [...previous, message] }
        })
      }
      setMessageDrafts(current => {
        const next = { ...current }
        delete next[targetId]
        return next
      })
    } catch {
      setChatError('Message was not confirmed as sent. Check the conversation before retrying.')
    } finally {
      sendLock.current = false
      setSending(false)
    }
  }

  const handleAttachment = event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
    if (!allowed.includes(file.type) || file.size > 10 * 1024 * 1024) {
      setChatError('Choose a JPEG, PNG, WebP, PDF or Word file under 10 MB.')
      return
    }
    setChatError('')
    updateDraft({ attachment: file })
  }

  const handleMarkSold = async () => {
    if (!selectedChat || !isSeller) return
    if (isDevSessionActive()) {
      const soldAt = new Date().toISOString()
      saveDevListing(selectedChat.product?.id, { status: 'sold', sold_at: soldAt })
      setChats(current => current.map(chat => chat.id === selectedChat.id ? { ...chat, sold_at: soldAt, product: { ...chat.product, status: 'sold' } } : chat))
      return
    }
    const { data, error } = await supabase.rpc('mark_listing_sold', { p_chat_id: selectedChat.id })
    if (error) { setChatError('Could not mark this sale as completed.'); return }
    setChats(current => current.map(chat => chat.id === selectedChat.id ? { ...chat, ...data, product: { ...chat.product, status: 'sold' } } : chat))
  }

  const handleReview = async () => {
    if (!selectedChat?.sold_at || !selectedChat.product || !currentUser || reviewBusy) return
    setReviewBusy(true)
    const payload = { chat_id: selectedChat.id, product_id: selectedChat.product.id, reviewer_id: currentUser.id, reviewed_user_id: selectedChat.otherUserId, rating: reviewRating, comment: reviewComment.trim() || null }
    const { data, error } = await supabase.from('reviews').insert(payload).select().single()
    if (error) setChatError('Could not publish your review.')
    else {
      setReviewsByChat(current => ({ ...current, [payload.chat_id]: [...(current[payload.chat_id] || []), data] }))
      setReviewComment('')
    }
    setReviewBusy(false)
  }

  const handleMakeOffer = async () => {
    if (!selectedChat?.product || !currentUser) return
    const amount = Number(String(offerAmount).replace(/[^0-9.]/g, ''))
    if (!Number.isFinite(amount) || amount <= 0) return

    if (!isDevSessionActive()) {
      const { data, error } = await supabase.from('offers').insert({ chat_id: selectedChat.id, buyer_id: currentUser.id, amount }).select().single()
      if (error) { setChatError('Could not send the offer. A pending offer may already exist.'); return }
      setOffers(current => ({ ...current, [selectedChat.id]: data }))
      setOfferAmount('')
      return
    }
    setOffers(current => ({
      ...current,
      [selectedChat.id]: {
        amount,
        status: 'pending',
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    }))
    setOfferAmount('')
  }

  const handleOfferDecision = async status => {
    if (!selectedChat) return
    if (!isDevSessionActive()) {
      const { data, error } = await supabase.from('offers').update({ status }).eq('id', selectedOffer.id).eq('status', 'pending').select().single()
      if (error) { setChatError('Could not update the offer. Please reload.'); return }
      setOffers(current => ({ ...current, [selectedChat.id]: data }))
      return
    }
    setOffers(current => ({
      ...current,
      [selectedChat.id]: {
        ...current[selectedChat.id],
        status,
        decidedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    }))
  }

  return (
    <div className="app-shell">
      <Navbar compact />

      <main className="container page-section">
        {chatError && <p role="alert" className="form-error">{chatError}</p>}
        {messageError && <p role="status">{messageError}</p>}
        <section className={`chat-layout ${(chatsLoading ? chatId || requestedProductId : mobileChatOpen) ? 'is-chat-open' : ''}`}>
          <aside className="panel chat-list">
            <div className="panel-pad" style={{ borderBottom: '1px solid var(--line)' }}>
              <h1 className="section-title" style={{ fontSize: '1.35rem' }}>Inbox</h1>
              <p className="section-subtitle">Ask about WOF, mileage, self-contained status and viewing times.</p>
            </div>

            <div className="chat-list-scroll">
              {chatsLoading ? <InboxSkeleton /> : chats.map(chat => (
                <button
                  className={`chat-item ${selectedChat?.id === chat.id ? 'is-active' : ''}`}
                  key={chat.id}
                  type="button"
                  onClick={() => {
                    setSelectedChatId(chat.id)
                    setMobileChatOpen(true)
                  }}
                >
                  {chat.product
                    ? <img src={chat.product.image || VEHICLE_PLACEHOLDER} alt="" />
                    : <span className="avatar chat-avatar">{chat.other_user?.[0]?.toUpperCase() || 'U'}</span>}
                  <span className="chat-item-copy">
                    <strong style={{ display: 'block' }}>{chat.other_user}</strong>
                    <span className="section-subtitle chat-item-title">{chat.product?.title || (chat.product_id ? 'Listing unavailable' : 'Listing removed')}</span>
                    <span className="chat-item-message" style={{ fontWeight: chat.unread ? 850 : 500 }}>{chat.last_message}</span>
                  </span>
                  <span style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                    <small className="chat-item-time" title={`${formatMessageDay(chat.last_message_at)} ${formatMessageTime(chat.last_message_at)}`}>
                      {formatMessageDay(chat.last_message_at) === 'Today' ? formatMessageTime(chat.last_message_at) : formatMessageDay(chat.last_message_at)}
                    </small>
                    {chat.unread > 0 && <span className="badge badge-accent">{chat.unread}</span>}
                  </span>
                </button>
              ))}
            </div>
          </aside>

          <section className="panel chat-main">
            {chatsLoading && <ConversationSkeleton />}
            {!chatsLoading && !selectedChat && (
              <div className="empty-state">
                <div>
                  <FiMessageSquare size={42} />
                  <h2>No conversations yet</h2>
                  <p>When you message a seller about a listing, it will show up here.</p>
                </div>
              </div>
            )}

            {selectedChat && (
              <div className="panel-pad chat-product" style={{ display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid var(--line)' }}>
                <button className="icon-btn mobile-chat-back" type="button" onClick={() => setMobileChatOpen(false)} aria-label="Back to chats">
                  <FiArrowLeft />
                </button>
                {selectedChat.product && <Link
                  className="chat-product-image-link"
                  to={`/product/${selectedChat.product.id}`}
                  aria-label={`View ${selectedChat.product.title}`}
                >
                  <img src={selectedChat.product.image || VEHICLE_PLACEHOLDER} alt={selectedChat.product.title} />
                </Link>}
                <div className="chat-product-copy">
                  <Link className="chat-profile-link" to={`/profile/${selectedChat.otherUserId}`}>
                    {selectedChat.other_user}
                  </Link>
                  {selectedChat.product ? (
                    <>
                      <p className="section-subtitle" style={{ marginTop: 2 }}>Re: {selectedChat.product.title}</p>
                      <p className="chat-price-line">
                        {selectedOffer?.status === 'accepted' ? 'Agreed price' : 'Listing price'}: <strong>{formatPrice(agreedPrice)}</strong>
                      </p>
                    </>
                  ) : (
                    <p className="section-subtitle" style={{ marginTop: 2 }}>{selectedChat.product_id ? 'Listing unavailable. Your conversation is kept here.' : 'Listing removed. Your conversation is kept here.'}</p>
                  )}
                </div>
                <div className="chat-product-actions">
                  {selectedChat.product && <Link to={`/product/${selectedChat.product.id}`} className="btn btn-secondary chat-view-listing">View listing<FiArrowRight /></Link>}
                  {isSeller && selectedChat.product && !selectedChat.sold_at && <button className="btn btn-ghost chat-mark-sold" type="button" onClick={handleMarkSold}><FiCheck />Mark as sold</button>}
                  {selectedChat.sold_at && <span className="sale-complete-label"><FiCheck />Sale completed</span>}
                  {selectedChat.product && !isSeller && offerReady && (
                    <div className="offer-inline" aria-label="Make an offer">
                      <input
                        className="field"
                        inputMode="numeric"
                        placeholder="Offer amount"
                        value={offerAmount}
                        disabled={selectedOffer?.status === 'pending'}
                        onChange={event => setOfferAmount(event.target.value)}
                        onKeyDown={event => event.key === 'Enter' && handleMakeOffer()}
                      />
                      <button className="btn btn-ghost offer-submit" type="button" disabled={selectedOffer?.status === 'pending'} onClick={handleMakeOffer}>
                        <FiTag />
                        {selectedOffer?.status === 'pending' ? 'Pending' : 'Make an offer'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {selectedChat && (
            <div className="messages" ref={messagesRef}>
              {messagesLoading && <MessagesSkeleton />}
              {messagesReady && messages.length === 0 && (
                <p className="chat-empty">Say hi to {selectedChat.other_user}. Your messages are private to this conversation.</p>
              )}
              {messages.map((message, index) => {
                const isMine = message.sender_id === 'me' || message.sender_id === currentUser?.id
                const attachmentUrl = message.attachment_url || attachmentUrls[message.attachment_path]
                const showDay = index === 0 || messageDayKey(message.created_at) !== messageDayKey(messages[index - 1]?.created_at)
                return (
                  <div className="message-entry" key={message.id}>
                    {showDay && <div className="message-day"><span>{formatMessageDay(message.created_at)}</span></div>}
                    <div className={`message ${isMine ? 'is-me' : ''}`}>
                      <div className="bubble">
                        <span className="message-content">{message.content}</span>
                        {(message.attachment_path || message.attachment_url) && (
                          !attachmentUrl ? <span className="message-file" role="status"><span className="sr-only">Loading attachment</span><Skeleton className="skeleton-attachment" /></span>
                            : message.attachment_type?.startsWith('image/')
                              ? <a className="message-image" href={attachmentUrl} target="_blank" rel="noreferrer"><img src={attachmentUrl} alt={message.attachment_name || 'Shared image'} /></a>
                              : <a className="message-file" href={attachmentUrl} target="_blank" rel="noreferrer"><FiFile />{message.attachment_name || 'Document'}</a>
                        )}
                        <span className="message-meta">
                          <time dateTime={message.created_at}>{formatMessageTime(message.created_at)}</time>
                          {isMine && (
                            <span className={`message-receipt ${message.read_at ? 'is-read' : ''}`} aria-label={message.read_at ? 'Read' : 'Delivered'}>
                              {message.read_at ? '✓✓' : '✓'}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}

              {selectedOffer && selectedChat.product && (
                <div className="message is-me">
                  <div className={`offer-card offer-${selectedOffer.status}`}>
                    <div className="offer-card-head">
                      <FiTag />
                      <div>
                        <strong>{formatPrice(selectedOffer.amount)}</strong>
                        <span>{selectedOffer.status === 'pending' ? 'Offer sent' : `Offer ${selectedOffer.status}`}</span>
                      </div>
                    </div>
                    {selectedOffer.status === 'pending' && isSeller && (
                      <div className="seller-offer-actions" aria-label="Seller offer controls">
                        <span>Seller response</span>
                        <button className="btn btn-primary" type="button" onClick={() => handleOfferDecision('accepted')}>
                          <FiCheck />
                          Accept
                        </button>
                        <button className="btn btn-secondary" type="button" onClick={() => handleOfferDecision('declined')}>
                          <FiX />
                          Decline
                        </button>
                      </div>
                    )}
                    {selectedOffer.status === 'pending' && !isSeller && <p>Pending seller response.</p>}
                    {selectedOffer.status === 'accepted' && <p>This agreed price is visible only in this conversation.</p>}
                    {selectedOffer.status === 'declined' && <p>The listing price remains {formatPrice(selectedChat.product?.price)} for this buyer.</p>}
                  </div>
                </div>
              )}
              {selectedChat.sold_at && currentUser && selectedChat.product && chatReviews && (
                <div className="sale-review-card">
                  {chatReviews.some(review => review.reviewer_id === currentUser.id) ? (
                    <p><FiCheck /> Your review has been published.</p>
                  ) : (
                    <>
                      <strong>{isSeller ? `Rate ${selectedChat.other_user} as a buyer` : 'Rate the seller and your purchase'}</strong>
                      <div className="review-stars" aria-label="Rating">
                        {[1,2,3,4,5].map(value => <button type="button" key={value} className={value <= reviewRating ? 'is-active' : ''} onClick={() => setReviewRating(value)} aria-label={`${value} stars`}><FiStar fill={value <= reviewRating ? 'currentColor' : 'none'} /></button>)}
                      </div>
                      <textarea className="field" rows={2} maxLength={1000} placeholder="Share your experience (optional)" value={reviewComment} onChange={event => setReviewComment(event.target.value)} />
                      <button className="btn btn-primary" type="button" disabled={reviewBusy} onClick={handleReview}>{reviewBusy ? 'Publishing...' : 'Publish review'}</button>
                    </>
                  )}
                </div>
              )}
            </div>
            )}

            {selectedChat && messagesLoading && <div className="chat-composer" aria-hidden="true"><Skeleton className="skeleton-field" /></div>}
            {selectedChat && messagesReady && (
              <div className="chat-composer">
                {!newMessage.trim() && !sending && (currentUser || isDevSessionActive()) && (
                  <MessageSuggestions
                    isSeller={isSeller}
                    isClosed={!selectedChat.product || Boolean(selectedChat.sold_at) || selectedChat.product.status === LISTING_STATUS.SOLD}
                    onChoose={content => {
                      updateDraft({ content })
                      messageInputRef.current?.focus()
                    }}
                  />
                )}
                {attachment && <div className="attachment-preview">{attachment.type.startsWith('image/') ? <FiImage /> : <FiFile />}<span>{attachment.name}</span><button type="button" disabled={sending} onClick={() => updateDraft({ attachment: null })} aria-label="Remove attachment"><FiX /></button></div>}
                <div className="chat-compose">
                  <input ref={attachmentInputRef} type="file" accept="image/jpeg,image/png,image/webp,.pdf,.doc,.docx" hidden onChange={handleAttachment} />
                  <button className="icon-btn chat-attach" type="button" disabled={sending} onClick={() => attachmentInputRef.current?.click()} aria-label="Attach photo or document"><FiPaperclip /></button>
                  <input
                    ref={messageInputRef}
                    className="field"
                    type="text"
                    aria-label="Message"
                    placeholder="Type a message..."
                    value={newMessage}
                    maxLength={5000}
                    disabled={sending}
                    onChange={event => updateDraft({ content: event.target.value })}
                    onKeyDown={event => event.key === 'Enter' && !event.nativeEvent.isComposing && handleSend()}
                  />
                  <button className="btn btn-primary" type="button" onClick={handleSend} disabled={sending || (!newMessage.trim() && !attachment)} aria-label="Send message">
                    <FiSend aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </section>
      </main>
      <Footer />
    </div>
  )
}
