import { useState, useEffect, useContext, useRef, useCallback } from 'react';
import axios from 'axios';
import { AuthContext } from '../context/AuthContext';
import { 
  Send, Sparkles, Plus, Trash2, BookOpen, ExternalLink, 
  HelpCircle, BarChart2, Layers, ChevronDown, ChevronUp, AlertTriangle,
  Camera, CheckCircle, RefreshCw, X
} from 'lucide-react';
import './AskAI.css';

// Markdown-Light Formatter (Zero-dependency, sanitizes HTML, renders bold, lists, code, LaTeX math)
function MarkdownLight({ content }) {
  if (!content) return null;

  // 1. Strip raw HTML tags to prevent XSS
  const sanitized = content.replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // Split lines
  const lines = sanitized.split('\n');
  const elements = [];
  let inCodeBlock = false;
  let codeBuffer = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        elements.push(
          <pre key={`code-${i}`}>
            <code>{codeBuffer.join('\n')}</code>
          </pre>
        );
        codeBuffer = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(line);
      continue;
    }

    // Format bold, code, inline LaTeX math
    const formatInline = (text) => {
      // Bold **text**
      const parts = text.split(/(\*\*.*?\*\*|`.*?`|\$.*?\$)/g);
      return parts.map((part, pIdx) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={pIdx}>{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return <code key={pIdx}>{part.slice(1, -1)}</code>;
        }
        if (part.startsWith('$') && part.endsWith('$')) {
          return <span key={pIdx} style={{ fontStyle: 'italic', fontFamily: 'serif' }}>{part.slice(1, -1)}</span>;
        }
        return part;
      });
    };

    if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      elements.push(
        <ul key={`ul-${i}`}>
          <li>{formatInline(line.trim().substring(2))}</li>
        </ul>
      );
    } else if (/^\d+\.\s/.test(line.trim())) {
      const text = line.trim().replace(/^\d+\.\s/, '');
      elements.push(
        <ol key={`ol-${i}`}>
          <li>{formatInline(text)}</li>
        </ol>
      );
    } else if (line.trim().length === 0) {
      elements.push(<div key={`empty-${i}`} style={{ height: '0.4rem' }} />);
    } else {
      elements.push(<p key={`p-${i}`}>{formatInline(line)}</p>);
    }
  }

  return <div className="md-content">{elements}</div>;
}

export default function AskAI() {
  const { backendUrl } = useContext(AuthContext);

  // Chat State
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [degradedNotice, setDegradedNotice] = useState(false);

  // Filters State
  const [availableFilters, setAvailableFilters] = useState({ subjects: [], branches: [], semesters: [], examYears: [] });
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');
  const [selectedYear, setSelectedYear] = useState('');

  // Modals & Panels State
  const [similarModalOpen, setSimilarModalOpen] = useState(false);
  const [similarResults, setSimilarResults] = useState([]);
  const [similarLoading, setSimilarLoading] = useState(false);

  const [practiceModalOpen, setPracticeModalOpen] = useState(false);
  const [practiceQuery, setPracticeQuery] = useState('');
  const [practiceQuestions, setPracticeQuestions] = useState([]);
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [showAnswerMap, setShowAnswerMap] = useState({});

  const [insightsModalOpen, setInsightsModalOpen] = useState(false);
  const [insightsData, setInsightsData] = useState(null);
  const [insightsLoading, setInsightsLoading] = useState(false);

  const [expandedSources, setExpandedSources] = useState({});

  // Snap-a-Question State
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);
  const [extractingPhoto, setExtractingPhoto] = useState(false);
  const [extractedQuestionText, setExtractedQuestionText] = useState('');
  const [photoConfidence, setPhotoConfidence] = useState('');
  const [photoSubjectGuess, setPhotoSubjectGuess] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [photoSearchResults, setPhotoSearchResults] = useState(null);
  const [photoSearching, setPhotoSearching] = useState(false);
  const [remainingPhotos, setRemainingPhotos] = useState(null);
  const fileInputRef = useRef(null);

  const messagesEndRef = useRef(null);

  // Auto-scroll to bottom of messages
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  // Load Filters & Chats on Mount
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        const [filtersRes, chatsRes] = await Promise.all([
          axios.get(`${backendUrl}/ai/filters`),
          axios.get(`${backendUrl}/ai/chats`)
        ]);
        setAvailableFilters(filtersRes.data);
        setChats(chatsRes.data);

        // If user has previous chats, load the most recent one
        if (chatsRes.data.length > 0) {
          loadChat(chatsRes.data[0]._id);
        }
      } catch (err) {
        console.error('Failed to load initial Ask AI data:', err);
      }
    };
    loadInitialData();
  }, [backendUrl]);

  // Load a single chat
  const loadChat = async (chatId) => {
    try {
      setLoading(true);
      setErrorBanner('');
      const res = await axios.get(`${backendUrl}/ai/chats/${chatId}`);
      setActiveChatId(res.data._id);
      setMessages(res.data.messages || []);
      if (res.data.filters) {
        setSelectedSubject(res.data.filters.subject || '');
        setSelectedBranch(res.data.filters.branch || '');
        setSelectedSemester(res.data.filters.semester || '');
        setSelectedYear(res.data.filters.examYear ? String(res.data.filters.examYear) : '');
      }
    } catch (err) {
      console.error('Failed to load chat:', err);
    } finally {
      setLoading(false);
    }
  };

  // Start a new chat
  const handleNewChat = () => {
    setActiveChatId(null);
    setMessages([]);
    setInputMessage('');
    setErrorBanner('');
    setDegradedNotice(false);
  };

  // Delete a chat
  const handleDeleteChat = async (e, chatId) => {
    e.stopPropagation();
    if (!window.confirm("Delete this conversation?")) return;
    try {
      await axios.delete(`${backendUrl}/ai/chats/${chatId}`);
      setChats(prev => prev.filter(c => c._id !== chatId));
      if (activeChatId === chatId) {
        handleNewChat();
      }
    } catch (err) {
      console.error('Failed to delete chat:', err);
    }
  };

  // Send message
  const handleSendMessage = async (customPrompt = null) => {
    const textToSend = (customPrompt || inputMessage).trim();
    if (!textToSend || loading) return;

    setErrorBanner('');
    setDegradedNotice(false);

    // Optimistically append user message
    const tempUserMsg = { role: 'user', content: textToSend, kind: 'chat' };
    setMessages(prev => [...prev, tempUserMsg]);
    setInputMessage('');
    setLoading(true);

    try {
      const filters = {};
      if (selectedSubject) filters.subject = selectedSubject;
      if (selectedBranch) filters.branch = selectedBranch;
      if (selectedSemester) filters.semester = selectedSemester;
      if (selectedYear) filters.examYear = Number(selectedYear);

      const res = await axios.post(`${backendUrl}/ai/chat`, {
        chatId: activeChatId,
        message: textToSend,
        filters
      });

      setActiveChatId(res.data.chatId);
      setMessages(prev => [...prev, res.data.message]);

      if (res.data.degraded) {
        setDegradedNotice(true);
      }

      // Refresh chat sidebar titles
      const chatsRes = await axios.get(`${backendUrl}/ai/chats`);
      setChats(chatsRes.data);
    } catch (err) {
      console.error('Chat error:', err);
      const errMsg = err.response?.data?.error || 'Failed to send message. Please try again.';
      setErrorBanner(errMsg);
      // Remove optimistic message on failure
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  // Find Similar Questions
  const handleFindSimilar = async (questionId) => {
    try {
      setSimilarLoading(true);
      setSimilarModalOpen(true);
      const res = await axios.post(`${backendUrl}/ai/similar`, { questionId, limit: 5 });
      setSimilarResults(res.data.results || []);
    } catch (err) {
      console.error('Similar search failed:', err);
      alert('Failed to find similar questions');
    } finally {
      setSimilarLoading(false);
    }
  };

  // Generate Practice Questions
  const handleGeneratePractice = async () => {
    if (!practiceQuery.trim()) return;
    try {
      setPracticeLoading(true);
      const res = await axios.post(`${backendUrl}/ai/practice`, {
        query: practiceQuery,
        filters: selectedSubject ? { subject: selectedSubject } : {},
        count: 5,
        includeAnswers: true
      });
      setPracticeQuestions(res.data.practice || []);
      setShowAnswerMap({});
    } catch (err) {
      console.error('Practice generator failed:', err);
      alert(err.response?.data?.error || err.message || 'Failed to generate practice questions');
    } finally {
      setPracticeLoading(false);
    }
  };

  // Snap-a-Question Helpers
  // Downscale image via HTML Canvas before upload (max 1600px longest side, 0.85 jpeg quality)
  const downscaleImage = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 1600;
          let { width, height } = img;
          if (width > maxSide || height > maxSide) {
            if (width > height) {
              height = Math.round((height * maxSide) / width);
              width = maxSide;
            } else {
              width = Math.round((width * maxSide) / height);
              height = maxSide;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob((blob) => {
            resolve(blob || file);
          }, 'image/jpeg', 0.85);
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSelectPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoError('');
    setPhotoSearchResults(null);
    setExtractedQuestionText('');
    setPhotoConfidence('');
    setPhotoSubjectGuess('');
    setPhotoFile(file);

    // Create local preview URL
    const previewUrl = URL.createObjectURL(file);
    setPhotoPreview(previewUrl);
    setPhotoModalOpen(true);

    // Auto-extract
    try {
      setExtractingPhoto(true);
      const optimizedBlob = await downscaleImage(file);
      const formData = new FormData();
      formData.append('photo', optimizedBlob, file.name);

      const res = await axios.post(`${backendUrl}/ai/photo/extract`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (res.data.remainingPhotosToday !== undefined) {
        setRemainingPhotos(res.data.remainingPhotosToday);
      }

      if (!res.data.isLegible || !res.data.containsQuestion) {
        setPhotoError('Could not clearly read an exam question from this image. Please upload a clearer photo.');
      } else {
        setExtractedQuestionText(res.data.questionText || '');
        setPhotoConfidence(res.data.confidence || 'medium');
        if (res.data.subjectGuess) {
          setPhotoSubjectGuess(res.data.subjectGuess);
        }
      }
    } catch (err) {
      console.error('Photo extraction error:', err);
      const msg = err.response?.data?.error || 'Failed to read question from image. Please try again or type manually.';
      setPhotoError(msg);
    } finally {
      setExtractingPhoto(false);
      // Reset input
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Search PYQs with confirmed text
  const handleSearchConfirmedPhotoText = async () => {
    if (!extractedQuestionText.trim()) return;
    try {
      setPhotoSearching(true);
      setPhotoError('');
      const filters = {};
      if (selectedSubject) filters.subject = selectedSubject;
      if (selectedBranch) filters.branch = selectedBranch;
      if (selectedSemester) filters.semester = selectedSemester;

      const res = await axios.post(`${backendUrl}/ai/search`, {
        query: extractedQuestionText.trim(),
        filters,
        limit: 5
      });
      setPhotoSearchResults(res.data.results || []);
    } catch (err) {
      console.error('Photo PYQ search error:', err);
      setPhotoError('Search failed. Please try again.');
    } finally {
      setPhotoSearching(false);
    }
  };

  // Explain this photo question in the main chat
  const handleExplainPhotoQuestion = () => {
    if (!extractedQuestionText.trim()) return;
    const text = extractedQuestionText.trim();
    setPhotoModalOpen(false);
    // Send to chat with kind: 'photo'
    handleSendMessage(`Explain this question from my photo:\n${text}`);
  };

  // Load PYQ Intelligence / Insights
  const handleOpenInsights = async () => {
    try {
      setInsightsModalOpen(true);
      setInsightsLoading(true);
      const res = await axios.get(`${backendUrl}/ai/insights`, {
        params: {
          subject: selectedSubject || undefined,
          branch: selectedBranch || undefined,
          semester: selectedSemester || undefined
        }
      });
      setInsightsData(res.data);
    } catch (err) {
      console.error('Failed to load insights:', err);
    } finally {
      setInsightsLoading(false);
    }
  };

  return (
    <div className="ask-ai-container">
      {/* Sidebar: Chat History */}
      <div className="chat-sidebar">
        <div className="chat-sidebar-header">
          <h3 style={{ fontSize: '1.1rem', margin: 0 }}>Conversations</h3>
        </div>

        <button onClick={handleNewChat} className="new-chat-btn">
          <Plus size={16} /> New Chat
        </button>

        <div className="chat-history-list">
          {chats.map(chat => (
            <div 
              key={chat._id}
              onClick={() => loadChat(chat._id)}
              className={`chat-history-item ${activeChatId === chat._id ? 'active' : ''}`}
            >
              <span className="chat-history-title">{chat.title || 'Conversation'}</span>
              <button 
                onClick={(e) => handleDeleteChat(e, chat._id)}
                className="delete-chat-btn"
                title="Delete chat"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {chats.length === 0 && (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', textAlign: 'center', marginTop: '1rem' }}>
              No previous chats yet.
            </p>
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="chat-main">
        {/* Header & Filter Controls */}
        <div className="chat-header">
          <div className="chat-header-top">
            <h2 style={{ fontSize: '1.25rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sparkles size={20} style={{ color: 'var(--accent-primary)' }} />
              Ask AI & Doubt Resolver
            </h2>

            <div className="chat-header-actions">
              <button 
                onClick={() => { setPracticeModalOpen(true); setPracticeQuery(selectedSubject || ''); }}
                className="header-action-btn"
                title="Generate practice questions"
              >
                <BookOpen size={15} /> Practice Generator
              </button>
              <button 
                onClick={handleOpenInsights}
                className="header-action-btn"
                title="View topic repetition & frequency"
              >
                <BarChart2 size={15} /> PYQ Intelligence
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="filter-bar">
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Filters:</span>
            <select 
              value={selectedSubject} 
              onChange={e => setSelectedSubject(e.target.value)}
              className="filter-select"
            >
              <option value="">All Subjects</option>
              {availableFilters.subjects.map(s => <option key={s} value={s}>{s}</option>)}
            </select>

            <select 
              value={selectedBranch} 
              onChange={e => setSelectedBranch(e.target.value)}
              className="filter-select"
            >
              <option value="">All Branches</option>
              {availableFilters.branches.map(b => <option key={b} value={b}>{b}</option>)}
            </select>

            <select 
              value={selectedSemester} 
              onChange={e => setSelectedSemester(e.target.value)}
              className="filter-select"
            >
              <option value="">All Semesters</option>
              {availableFilters.semesters.map(sm => <option key={sm} value={sm}>{sm}</option>)}
            </select>

            <select 
              value={selectedYear} 
              onChange={e => setSelectedYear(e.target.value)}
              className="filter-select"
            >
              <option value="">All Years</option>
              {availableFilters.examYears.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>

        {/* Error / Degraded notice banner */}
        {errorBanner && (
          <div style={{ padding: '0.6rem 1.2rem', background: 'rgba(220, 53, 69, 0.15)', color: 'var(--danger-color)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem' }}>
            <AlertTriangle size={16} /> {errorBanner}
          </div>
        )}
        {degradedNotice && (
          <div style={{ padding: '0.4rem 1.2rem', background: 'rgba(255, 193, 7, 0.15)', color: '#ffc107', fontSize: '0.8rem' }}>
            Notice: AI quota is busy; showing keyword matches for source retrieval.
          </div>
        )}

        {/* Messages List */}
        <div className="messages-container">
          {messages.length === 0 && (
            <div className="empty-chat-state">
              <Sparkles size={40} style={{ color: 'var(--accent-primary)', opacity: 0.8 }} />
              <h3>What would you like to prepare today?</h3>
              <p>Ask doubts, explore previous year questions, or generate practice questions based strictly on approved papers.</p>

              <div className="quick-prompts-grid">
                <div 
                  className="quick-prompt-card"
                  onClick={() => handleSendMessage("Explain deadlock conditions with examples from our OS papers.")}
                >
                  <strong>Explain with PYQs:</strong>
                  <p style={{ margin: '4px 0 0 0', color: 'var(--text-secondary)' }}>Deadlock conditions & prevention in Operating Systems.</p>
                </div>

                <div 
                  className="quick-prompt-card"
                  onClick={() => handleSendMessage("Find previous-year questions about database normalization and 3NF.")}
                >
                  <strong>Find PYQs:</strong>
                  <p style={{ margin: '4px 0 0 0', color: 'var(--text-secondary)' }}>Normalization, 2NF, 3NF in DBMS.</p>
                </div>

                <div 
                  className="quick-prompt-card"
                  onClick={() => handleSendMessage("Give me practice questions on DFA and regular languages.")}
                >
                  <strong>Practice Generator:</strong>
                  <p style={{ margin: '4px 0 0 0', color: 'var(--text-secondary)' }}>Practice questions on Automata and TOC.</p>
                </div>

                <div 
                  className="quick-prompt-card"
                  onClick={() => handleSendMessage("Which topics are repeated most in this subject?")}
                >
                  <strong>Repeat Analysis:</strong>
                  <p style={{ margin: '4px 0 0 0', color: 'var(--text-secondary)' }}>Most repeated topics and questions.</p>
                </div>
              </div>
            </div>
          )}

          {messages.map((msg, idx) => (
            <div key={idx} className={`message-row ${msg.role}`}>
              <div className="message-bubble">
                {msg.role === 'assistant' ? (
                  <MarkdownLight content={msg.content} />
                ) : (
                  msg.content
                )}
              </div>

              {/* Grounded PYQ Source Cards */}
              {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                <div className="sources-section">
                  <div className="sources-header">
                    <Layers size={14} /> Grounded Sources ({msg.sources.length} Verified PYQs Used):
                  </div>
                  {msg.sources.map((src, sIdx) => {
                    const isUnavailable = src.sourceStatus === 'unavailable';
                    const isExpanded = Boolean(expandedSources[`${idx}-${sIdx}`]);

                    return (
                      <div 
                        key={sIdx} 
                        className={`source-card ${isUnavailable ? 'unavailable' : ''}`}
                      >
                        <div className="source-meta-row">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="source-tag">[S{sIdx + 1}]</span>
                            <span className="source-badges">
                              <strong>{src.subject}</strong> | Year: {src.examYear} {src.questionNumber ? `| Q: ${src.questionNumber}` : ''}
                            </span>
                          </div>

                          {src.repeatCount > 1 && (
                            <span className="source-repeat-badge">
                              Asked {src.repeatCount} times
                            </span>
                          )}
                        </div>

                        {/* Question Text */}
                        <div style={{ fontSize: '0.85rem', color: isUnavailable ? 'var(--text-secondary)' : 'var(--text-primary)', marginTop: '4px' }}>
                          {isExpanded || (src.questionText || '').length <= 140
                            ? src.questionText
                            : `${src.questionText.slice(0, 140)}...`}
                          
                          {(src.questionText || '').length > 140 && (
                            <button 
                              onClick={() => setExpandedSources(prev => ({ ...prev, [`${idx}-${sIdx}`]: !isExpanded }))}
                              style={{ background: 'transparent', border: 'none', color: 'var(--accent-secondary)', cursor: 'pointer', padding: '0 4px', fontSize: '0.75rem' }}
                            >
                              {isExpanded ? 'Less' : 'More'}
                            </button>
                          )}
                        </div>

                        {/* Actions */}
                        {!isUnavailable ? (
                          <div className="source-actions">
                            {src.sourceFileUrl && (
                              <a 
                                href={src.sourceFileUrl.startsWith('http') 
                                  ? src.sourceFileUrl 
                                  : `${backendUrl.replace('/api', '')}/${src.sourceFileUrl.replace(/\\/g, '/')}`} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="source-action-link"
                              >
                                <ExternalLink size={12} /> View PDF
                              </a>
                            )}
                            <button 
                              onClick={() => handleFindSimilar(src.questionId)}
                              className="source-action-link"
                            >
                              <HelpCircle size={12} /> Find Similar
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                            Source paper is no longer active
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="message-row assistant">
              <div className="message-bubble" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={16} className="spinning-icon" /> Thinking and retrieving verified PYQs...
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="chat-input-bar">
          {/* Snap-a-Question Camera/Photo Upload Button */}
          <input 
            type="file" 
            ref={fileInputRef} 
            accept="image/jpeg,image/png,image/webp" 
            capture="environment" 
            style={{ display: 'none' }} 
            onChange={handleSelectPhoto} 
          />
          <button 
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="chat-photo-btn"
            title="Snap a Question (Upload photo)"
            disabled={loading || extractingPhoto}
          >
            <Camera size={19} />
          </button>

          <textarea
            value={inputMessage}
            onChange={e => setInputMessage(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            placeholder="Ask a question about your Previous Year Question Papers (e.g., 'Explain ACID properties with DBMS questions')..."
            rows={1}
            className="chat-textarea"
            disabled={loading}
          />
          <button 
            onClick={() => handleSendMessage()} 
            disabled={loading || !inputMessage.trim()}
            className="chat-send-btn"
          >
            <Send size={18} />
          </button>
        </div>
      </div>

      {/* Modal: Similar Questions Finder */}
      {similarModalOpen && (
        <div className="ai-modal-overlay" onClick={() => setSimilarModalOpen(false)}>
          <div className="ai-modal-content" onClick={e => e.stopPropagation()}>
            <div className="ai-modal-header">
              <h3 style={{ margin: 0 }}>Similar Approved PYQs</h3>
              <button className="close-modal-btn" onClick={() => setSimilarModalOpen(false)}>✕</button>
            </div>

            {similarLoading ? (
              <p>Searching vector embeddings...</p>
            ) : similarResults.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)' }}>No similar approved questions found.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                {similarResults.map((sim, i) => (
                  <div key={i} className="source-card">
                    <div className="source-meta-row">
                      <span className="source-badges">
                        <strong>{sim.subject}</strong> | Year: {sim.examYear} {sim.questionNumber ? `| Q: ${sim.questionNumber}` : ''}
                      </span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--accent-secondary)' }}>
                        Match: {Math.round(sim.score * 100)}%
                      </span>
                    </div>
                    <p style={{ margin: '4px 0', fontSize: '0.9rem' }}>{sim.questionText}</p>
                    {sim.sourceFileUrl && (
                      <a 
                        href={sim.sourceFileUrl.startsWith('http') ? sim.sourceFileUrl : `${backendUrl.replace('/api', '')}/${sim.sourceFileUrl}`} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="source-action-link"
                      >
                        <ExternalLink size={12} /> View Original Paper
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Practice Question Generator */}
      {practiceModalOpen && (
        <div className="ai-modal-overlay" onClick={() => setPracticeModalOpen(false)}>
          <div className="ai-modal-content" onClick={e => e.stopPropagation()}>
            <div className="ai-modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <BookOpen size={20} /> Practice Question Generator
              </h3>
              <button className="close-modal-btn" onClick={() => setPracticeModalOpen(false)}>✕</button>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Generate novel exam-style practice questions inspired by real Previous Year Questions from ExamNidhi.
            </p>

            <div style={{ display: 'flex', gap: '0.8rem', marginBottom: '1.2rem' }}>
              <input 
                type="text" 
                value={practiceQuery}
                onChange={e => setPracticeQuery(e.target.value)}
                placeholder="Enter topic (e.g. CPU Scheduling, Normalization, DFA)..."
                className="input-glass"
                style={{ flex: 1 }}
              />
              <button 
                onClick={handleGeneratePractice} 
                disabled={practiceLoading || !practiceQuery.trim()}
                className="btn-primary"
              >
                {practiceLoading ? 'Generating...' : 'Generate 5 Questions'}
              </button>
            </div>

            {practiceQuestions.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {practiceQuestions.map((pq, idx) => (
                  <div key={idx} className="practice-card">
                    <span className="practice-badge">AI-Generated Practice Question</span>
                    <strong style={{ fontSize: '0.95rem' }}>Q{idx + 1}. {pq.prompt}</strong>
                    
                    {pq.answer && (
                      <div>
                        <button 
                          onClick={() => setShowAnswerMap(prev => ({ ...prev, [idx]: !prev[idx] }))}
                          style={{ background: 'transparent', border: 'none', color: 'var(--accent-secondary)', cursor: 'pointer', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '4px', padding: 0 }}
                        >
                          {showAnswerMap[idx] ? <><ChevronUp size={14} /> Hide Model Answer</> : <><ChevronDown size={14} /> Show Model Answer</>}
                        </button>
                        {showAnswerMap[idx] && (
                          <div style={{ marginTop: '0.6rem', padding: '0.6rem 0.8rem', background: 'rgba(0,0,0,0.15)', borderRadius: '6px', fontSize: '0.85rem' }}>
                            <MarkdownLight content={pq.answer} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: PYQ Intelligence & Topic Trends */}
      {insightsModalOpen && (
        <div className="ai-modal-overlay" onClick={() => setInsightsModalOpen(false)}>
          <div className="ai-modal-content" onClick={e => e.stopPropagation()}>
            <div className="ai-modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <BarChart2 size={20} /> PYQ Intelligence: {selectedSubject || 'All Subjects'}
              </h3>
              <button className="close-modal-btn" onClick={() => setInsightsModalOpen(false)}>✕</button>
            </div>

            {insightsLoading ? (
              <p>Analyzing topic repetition and frequency...</p>
            ) : !insightsData ? (
              <p style={{ color: 'var(--text-secondary)' }}>No intelligence data available.</p>
            ) : (
              <div>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Factual history derived from approved papers ({insightsData.totalQuestions} questions analyzed).
                </p>

                <h4 style={{ marginBottom: '0.6rem' }}>Top Repeated Topics</h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem', marginBottom: '1.5rem' }}>
                  {insightsData.topTopics.map((top, tIdx) => (
                    <div key={tIdx} className="glass-panel" style={{ padding: '0.6rem 0.8rem', borderRadius: '8px' }}>
                      <strong style={{ fontSize: '0.85rem' }}>{top.topic}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        Asked {top.count} times ({top.years.join(', ')})
                      </div>
                    </div>
                  ))}
                  {insightsData.topTopics.length === 0 && <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>No topic data recorded yet.</p>}
                </div>

                <h4 style={{ marginBottom: '0.6rem' }}>Identified Repeat Question Clusters</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  {insightsData.repeatClusters.map((cluster, cIdx) => (
                    <div key={cIdx} className="source-card">
                      <div className="source-meta-row">
                        <span className="source-repeat-badge">
                          Appeared in {cluster.repeatCount} papers (Years: {cluster.years.join(', ')})
                        </span>
                        {cluster.topic && <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Topic: {cluster.topic}</span>}
                      </div>
                      <p style={{ margin: '6px 0 0 0', fontSize: '0.88rem' }}>{cluster.questionText}</p>
                    </div>
                  ))}
                  {insightsData.repeatClusters.length === 0 && (
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      No cross-year identical repeats detected in current papers.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Snap-a-Question Confirmation & PYQ Results */}
      {photoModalOpen && (
        <div className="ai-modal-overlay" onClick={() => setPhotoModalOpen(false)}>
          <div className="ai-modal-content photo-modal" onClick={e => e.stopPropagation()}>
            <div className="ai-modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Camera size={20} style={{ color: 'var(--accent-primary)' }} />
                Snap-a-Question (Photo PYQ Search)
              </h3>
              <button className="close-modal-btn" onClick={() => setPhotoModalOpen(false)}>✕</button>
            </div>

            {/* Privacy notice */}

            {/* Photo Preview & Extraction State */}
            <div style={{ display: 'grid', gridTemplateColumns: photoPreview ? '140px 1fr' : '1fr', gap: '1rem', marginBottom: '1rem' }}>
              {photoPreview && (
                <div style={{ borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-color)', height: '140px', background: '#000' }}>
                  <img src={photoPreview} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                </div>
              )}

              <div>
                {extractingPhoto ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '10px' }}>
                    <RefreshCw size={24} className="spinning-icon" style={{ color: 'var(--accent-primary)' }} />
                    <span style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>Reading question from photo with AI...</span>
                  </div>
                ) : photoError ? (
                  <div style={{ padding: '0.8rem', background: 'rgba(220, 53, 69, 0.1)', border: '1px solid var(--danger-color)', borderRadius: '8px', color: 'var(--danger-color)', fontSize: '0.85rem' }}>
                    <p style={{ margin: 0 }}>{photoError}</p>
                    <button 
                      onClick={() => fileInputRef.current?.click()} 
                      style={{ marginTop: '8px', background: 'var(--danger-color)', color: '#fff', border: 'none', padding: '4px 10px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.8rem' }}
                    >
                      Try Another Photo
                    </button>
                  </div>
                ) : (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: 'var(--text-primary)' }}>
                      Check the text before searching (you can edit any reading errors):
                    </label>
                    <textarea 
                      value={extractedQuestionText}
                      onChange={e => setExtractedQuestionText(e.target.value)}
                      rows={5}
                      style={{
                        width: '100%',
                        padding: '0.6rem',
                        borderRadius: '6px',
                        background: 'var(--input-bg, rgba(255,255,255,0.05))',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-color)',
                        fontSize: '0.9rem',
                        fontFamily: 'inherit',
                        resize: 'vertical'
                      }}
                      placeholder="Extracted question text will appear here..."
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {photoConfidence && `AI Read Confidence: ${photoConfidence.toUpperCase()}`}
                        {photoSubjectGuess && ` · Subject: ${photoSubjectGuess}`}
                      </span>
                      <button 
                        onClick={() => fileInputRef.current?.click()} 
                        style={{ background: 'transparent', border: 'none', color: 'var(--accent-secondary)', fontSize: '0.75rem', cursor: 'pointer' }}
                      >
                        Retake Photo
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            {!extractingPhoto && extractedQuestionText.trim() && (
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginBottom: '1rem' }}>
                <button 
                  onClick={handleSearchConfirmedPhotoText}
                  disabled={photoSearching}
                  className="header-action-btn"
                  style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  {photoSearching ? <RefreshCw size={14} className="spinning-icon" /> : <Layers size={14} />}
                  Search Approved PYQs
                </button>
                <button 
                  onClick={handleExplainPhotoQuestion}
                  className="header-action-btn"
                  style={{ background: 'var(--accent-primary)', color: '#fff', border: 'none', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Sparkles size={14} /> Explain This Question
                </button>
              </div>
            )}

            {/* Search Results in Modal */}
            {photoSearchResults && (
              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <h4 style={{ margin: '0 0 0.8rem 0', fontSize: '0.95rem' }}>
                  Matching Approved PYQs ({photoSearchResults.length} found):
                </h4>
                {photoSearchResults.length === 0 ? (
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    No matching approved questions found in the selected filters. You can still click &quot;Explain This Question&quot; to get an academic explanation!
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', maxHeight: '250px', overflowY: 'auto' }}>
                    {photoSearchResults.map((src, sIdx) => (
                      <div key={sIdx} className="source-card">
                        <div className="source-meta-row">
                          <span className="source-badges">
                            <strong>{src.subject}</strong> | Year: {src.examYear} {src.questionNumber ? `| Q: ${src.questionNumber}` : ''}
                          </span>
                        </div>
                        <p style={{ margin: '6px 0', fontSize: '0.85rem' }}>{src.questionText}</p>
                        <div className="source-actions">
                          {src.sourceFileUrl && (
                            <a 
                              href={src.sourceFileUrl.startsWith('http') ? src.sourceFileUrl : `${backendUrl.replace('/api', '')}/${src.sourceFileUrl.replace(/\\/g, '/')}`} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="source-action-link"
                            >
                              <ExternalLink size={12} /> View PDF
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

