import React, { useState } from 'react';
import { Mail, Send, Sparkles, User, LogOut, ChevronRight, Edit3, ShieldCheck, Zap, Smile, BookOpen, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { auth, googleProvider } from './firebase';
import { signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';

function App() {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(null);
  const [recipient, setRecipient] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [situation, setSituation] = useState('');
  const [tone, setTone] = useState('Professional');
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(null);
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const tones = [
    { name: 'Professional', icon: ShieldCheck, color: 'text-indigo-400' },
    { name: 'Urgent', icon: Zap, color: 'text-rose-400' },
    { name: 'Friendly', icon: Smile, color: 'text-emerald-400' },
    { name: 'Formal', icon: BookOpen, color: 'text-amber-400' }
  ];

  const [refinementText, setRefinementText] = useState('');
  const [refining, setRefining] = useState(false);
  const [refinementStep, setRefinementStep] = useState(null); // 'drafting' | 'auditing' | 'polishing' | null
  const [previousDraft, setPreviousDraft] = useState(null);
  const [isComparing, setIsComparing] = useState(false);

  const handleLogin = async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential.accessToken;

      setUser(result.user);
      setAccessToken(token);
    } catch (error) {
      console.error('Login Error:', error);
      alert('Login failed. Check console for details.');
    }
  };

  const handleLogout = () => {
    signOut(auth);
    setUser(null);
    setAccessToken(null);
    setDraft(null);
    setSituation('');
  };

  const updateMetadata = (metadata) => {
    if (metadata) {
      if (metadata.to) setRecipient(metadata.to);
      if (metadata.recipient_name) setRecipientName(metadata.recipient_name);
      if (metadata.cc) { setCc(metadata.cc); setShowCcBcc(true); }
      if (metadata.bcc) { setBcc(metadata.bcc); setShowCcBcc(true); }
    }
  };

  const [contextFiles, setContextFiles] = useState([]);
  const contextInputRef = React.useRef(null);

  const handleContextChange = async (e) => {
    const files = Array.from(e.target.files);
    const newContext = await Promise.all(
      files.map(async (file) => {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            resolve({
              name: file.name,
              type: file.type,
              content: reader.result.split(',')[1]
            });
          };
          reader.readAsDataURL(file);
        });
      })
    );
    setContextFiles([...contextFiles, ...newContext]);
  };

  const removeContext = (index) => {
    setContextFiles(contextFiles.filter((_, i) => i !== index));
  };

  const handleGenerate = async () => {
    if (!situation) return;
    setLoading(true);
    const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
    try {
      const response = await axios.post(`${API_URL}/api/generate-draft`, {
        situation,
        tone,
        userName: user.displayName,
        recipient,
        cc,
        bcc,
        contextFiles: contextFiles
      });
      setDraft(response.data);
      updateMetadata(response.data.metadata);
      setLoading(false);
    } catch (error) {
      console.error(error);
      const serverMsg = error.response?.data?.error;
      alert(`AI Generation Failed: ${serverMsg || 'Check if server/Ollama is running.'}`);
      setLoading(false);
    }
  };

  const handleRefine = async (customInstructions) => {
    const finalInstructions = customInstructions || refinementText;
    if (!finalInstructions) return;
    
    setRefining(true);
    setRefinementStep('drafting');
    setPreviousDraft({ ...draft, metadata: { recipient, cc, bcc } }); // Save original
    
    const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
    try {
      // Simulate "Polishing" step since it's a single-shot refinement
      setTimeout(() => setRefinementStep('polishing'), 2000);

      const response = await axios.post(`${API_URL}/api/generate-draft`, {
        isRefinement: true,
        currentDraft: draft.body,
        instructions: finalInstructions,
        userName: user.displayName,
        recipient: recipient || recipientName,
        cc: cc,
        bcc: bcc,
        contextFiles: contextFiles
      });
      setDraft(response.data);
      updateMetadata(response.data.metadata);
      setIsComparing(true); // Enter comparison view
      setRefinementText('');
      setRefining(false);
      setRefinementStep(null);
    } catch (error) {
      console.error(error);
      alert('Refinement failed. Please try again.');
      setRefining(false);
      setRefinementStep(null);
    }
  };

  const [attachments, setAttachments] = useState([]);
  const fileInputRef = React.useRef(null);

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files);
    const newAttachments = await Promise.all(
      files.map(async (file) => {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            resolve({
              name: file.name,
              type: file.type,
              content: reader.result.split(',')[1] // Base64 content
            });
          };
          reader.readAsDataURL(file);
        });
      })
    );
    setAttachments([...attachments, ...newAttachments]);
  };

  const removeAttachment = (index) => {
    setAttachments(attachments.filter((_, i) => i !== index));
  };

  const handleSend = async () => {
    if (!accessToken) {
      alert('Please log in again to refresh permission.');
      return;
    }
    setSending(true);
    const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
    try {
      await axios.post(`${API_URL}/api/send-email`, {
        to: recipient,
        cc: cc,
        bcc: bcc,
        subject: draft.subject,
        body: draft.body,
        accessToken: accessToken,
        attachments: [...contextFiles, ...attachments]
      });
      setSending(false);
      setStatus('Email dispatched successfully with attachments!');
      setTimeout(() => setStatus(null), 3000);
      setDraft(null);
      setSituation('');
      setRecipient('');
      setCc('');
      setBcc('');
      setAttachments([]);
      setShowCcBcc(false);
    } catch (error) {
      console.error(error);
      const serverMsg = error.response?.data?.message;
      if (error.response?.status === 403 && serverMsg) {
        alert(serverMsg);
      } else {
        alert('Failed to send email. Check logs.');
      }
      setSending(false);
      fetchHistory();
    }
  };

  const fetchHistory = async () => {
    const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
    try {
      const response = await axios.get(`${API_URL}/api/history`);
      setHistory(response.data);
    } catch (error) {
      console.error("Fetch History Error:", error);
    }
  };

  React.useEffect(() => {
    if (user) {
      fetchHistory();
    }
  }, [user]);

  return (
    <div className="min-h-screen w-full bg-[#020617] text-slate-200 flex flex-col items-center justify-center p-4 selection:bg-indigo-500/30 font-sans overflow-hidden">

      <input 
        type="file" 
        multiple 
        className="hidden" 
        ref={fileInputRef} 
        onChange={handleFileChange} 
      />

      {/* Background Glow */}
      <div className="fixed top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-indigo-600/10 blur-[130px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-purple-600/10 blur-[130px] rounded-full" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[30%] h-[30%] bg-blue-600/5 blur-[100px] rounded-full" />
      </div>

      <AnimatePresence mode="wait">
        {!user ? (
          <motion.div
            key="login-screen"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="w-full max-w-lg space-y-8 text-center z-10"
          >
            <div className="space-y-4">
              <motion.div
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 260, damping: 20 }}
                className="w-20 h-20 bg-gradient-to-tr from-indigo-500 to-violet-600 rounded-[2rem] flex items-center justify-center shadow-2xl shadow-indigo-500/40 mx-auto"
              >
                <Sparkles className="w-10 h-10 text-white" />
              </motion.div>
              <div className="space-y-2">
                <h1 className="text-4xl md:text-5xl font-black tracking-tight text-white uppercase italic">
                  Email <span className="text-indigo-500 italic block mt-1">Agent</span>
                </h1>
                <p className="text-slate-500 font-bold uppercase tracking-[0.3em] text-[10px]">Your Personal Communication AI</p>
              </div>
            </div>

            <div className="bg-slate-900/40 backdrop-blur-2xl border border-white/5 p-10 rounded-[3rem] shadow-2xl space-y-8">
              <div className="space-y-3">
                <h2 className="text-lg font-black text-slate-100 uppercase tracking-widest">Welcome Back</h2>
                <p className="text-slate-500 text-sm font-bold leading-relaxed">Sign in with your personal Google account to start sending professional emails with AI precision.</p>
              </div>

              <button
                onClick={handleLogin}
                className="w-full py-5 bg-white text-slate-950 font-black rounded-2xl hover:bg-slate-200 transition-all flex items-center justify-center gap-4 text-sm shadow-[0_0_40px_rgba(255,255,255,0.1)] active:scale-95 group"
              >
                <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="G" className="w-5 h-5" />
                CONTINUE WITH GOOGLE
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>

              <div className="flex items-center gap-3 justify-center text-[10px] text-slate-600 font-black uppercase tracking-[0.2em]">
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                Secure Agentic Access
              </div>
            </div>

            <p className="text-[9px] text-slate-700 font-black uppercase tracking-[0.5em] pt-4 italic">Powered by Firebase & Gmail API</p>
          </motion.div>
        ) : (
          <motion.div
            key="dashboard"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-6xl bg-slate-900/40 backdrop-blur-3xl border border-slate-800/50 rounded-[2.5rem] shadow-2xl overflow-hidden z-10"
          >
            {/* Header */}
            <div className="px-8 py-6 border-b border-white/5 flex items-center justify-between bg-white/5">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-gradient-to-tr from-indigo-500 to-violet-600 rounded-2xl flex items-center justify-center shadow-lg shadow-indigo-500/30">
                  <Sparkles className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h1 className="text-xl font-black tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">EMAIL AGENT</h1>
                  <div className="flex items-center gap-1.5">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <p className="text-[10px] text-slate-500 uppercase tracking-[0.2em] font-black italic">Personal Edition</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <button
                  onClick={() => setShowHistory(!showHistory)}
                  className="p-2.5 bg-white/5 hover:bg-white/10 rounded-xl border border-white/5 transition-all text-slate-400 hover:text-white"
                  title="View History"
                >
                  <BookOpen size={20} />
                </button>
                <div className="text-right hidden sm:block">
                  <p className="text-sm font-bold truncate max-w-[120px]">{user.displayName}</p>
                  <button onClick={handleLogout} className="text-[10px] text-slate-500 hover:text-rose-400 font-bold uppercase tracking-widest transition-colors flex items-center gap-1 ml-auto">
                    <LogOut size={10} /> Logout
                  </button>
                </div>
                <img src={user.photoURL} alt="user" className="w-10 h-10 rounded-full border-2 border-indigo-500/50 shadow-lg" />
              </div>
            </div>

            <div className="p-8">
              <AnimatePresence mode="wait">
                {!draft ? (
                  <motion.div
                    key="input-form"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.02 }}
                    className="space-y-6"
                  >
                    <input 
                      type="file" 
                      multiple 
                      accept=".pdf,.txt"
                      className="hidden" 
                      ref={contextInputRef} 
                      onChange={handleContextChange} 
                    />

                    <div className="flex items-center justify-between ml-1">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">Recipient</label>
                      <button
                        onClick={() => setShowCcBcc(!showCcBcc)}
                        className="text-[9px] font-black text-indigo-400 hover:text-indigo-300 uppercase tracking-widest transition-colors flex items-center gap-1"
                      >
                        {showCcBcc ? '- Hide CC/BCC' : '+ Add CC/BCC'}
                      </button>
                    </div>
                    <div className="relative group">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-600 group-focus-within:text-indigo-400 transition-colors" />
                      <input
                        type="email"
                        value={recipient || ''}
                        onChange={(e) => setRecipient(e.target.value)}
                        placeholder="primary@example.com"
                        className="w-full bg-slate-950/40 border border-slate-800/50 rounded-2xl py-4 pl-12 pr-4 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 transition-all text-slate-200 placeholder:text-slate-700 font-bold text-sm"
                      />
                    </div>

                    <AnimatePresence>
                      {showCcBcc && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden space-y-4"
                        >
                          <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] ml-1">CC</label>
                              <input
                                type="text"
                                value={cc || ''}
                                onChange={(e) => setCc(e.target.value)}
                                placeholder="cc@example.com"
                                className="w-full bg-slate-950/40 border border-slate-800/50 rounded-xl py-3 px-4 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 transition-all text-slate-200 placeholder:text-slate-700 font-bold text-xs"
                              />
                            </div>
                            <div className="space-y-2">
                              <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] ml-1">BCC</label>
                              <input
                                type="text"
                                value={bcc || ''}
                                onChange={(e) => setBcc(e.target.value)}
                                placeholder="bcc@example.com"
                                className="w-full bg-slate-950/40 border border-slate-800/50 rounded-xl py-3 px-4 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 transition-all text-slate-200 placeholder:text-slate-700 font-bold text-xs"
                              />
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="space-y-2">
                      <div className="flex justify-between items-center ml-1">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">The Situation</label>
                        <div className="flex gap-2">
                          {tones.map((t) => (
                            <button
                              key={t.name}
                              onClick={() => setTone(t.name)}
                              className={`p-1.5 rounded-lg border transition-all ${tone === t.name ? 'bg-indigo-500/20 border-indigo-500/50' : 'bg-transparent border-transparent hover:border-slate-800'}`}
                              title={t.name}
                            >
                              <t.icon className={`w-3.5 h-3.5 ${tone === t.name ? t.color : 'text-slate-600'}`} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="relative group">
                        <div className="absolute left-4 top-6">
                          <Edit3 className="w-5 h-5 text-slate-600 group-focus-within:text-violet-400 transition-colors" />
                        </div>
                        <textarea
                          value={situation || ''}
                          onChange={(e) => setSituation(e.target.value)}
                          placeholder="Example: Tell my project lead I'm running 30 mins late but will finish the report by EOD."
                          className="w-full bg-slate-950/40 border border-slate-800/50 rounded-[2rem] py-5 pl-12 pr-6 min-h-[140px] focus:outline-none focus:ring-1 focus:ring-violet-500/50 transition-all text-slate-200 placeholder:text-slate-700 resize-none font-bold text-sm leading-relaxed"
                        />
                      </div>
                    </div>

                    {/* Context Documents */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between ml-1">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">Context Documents (PDF/TXT)</label>
                        <button 
                          onClick={() => contextInputRef.current?.click()}
                          className="text-[9px] font-black text-indigo-400 hover:text-indigo-300 uppercase tracking-widest transition-colors"
                        >
                          + Upload Context
                        </button>
                      </div>
                      
                      {contextFiles.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {contextFiles.map((file, idx) => (
                            <motion.div 
                              initial={{ scale: 0.8, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              key={idx} 
                              className="bg-indigo-500/10 border border-indigo-500/20 rounded-xl px-3 py-2 flex items-center gap-2"
                            >
                              <BookOpen className="w-3 h-3 text-indigo-400" />
                              <span className="text-[10px] font-bold text-indigo-300">{file.name}</span>
                              <button onClick={() => removeContext(idx)} className="text-indigo-500/50 hover:text-rose-400 transition-colors">
                                <LogOut className="w-3 h-3 rotate-180" />
                              </button>
                            </motion.div>
                          ))}
                        </div>
                      ) : (
                        <div 
                          onClick={() => contextInputRef.current?.click()}
                          className="border border-dashed border-slate-800 rounded-2xl py-8 flex flex-col items-center justify-center gap-2 cursor-pointer hover:bg-white/5 transition-all group"
                        >
                          <BookOpen className="w-6 h-6 text-slate-700 group-hover:text-indigo-500 transition-colors" />
                          <p className="text-[10px] font-black text-slate-700 uppercase tracking-widest group-hover:text-slate-500">No context documents added</p>
                        </div>
                      )}
                    </div>

                    <button
                      onClick={handleGenerate}
                      disabled={loading || !situation}
                      className="w-full h-16 bg-gradient-to-r from-indigo-600 via-indigo-700 to-violet-700 hover:from-indigo-500 hover:to-violet-600 text-white font-black rounded-2xl shadow-xl flex items-center justify-center gap-3 transition-all active:scale-[0.98] disabled:opacity-20 uppercase tracking-widest text-xs"
                    >
                      {loading ? (
                        <div className="w-6 h-6 border-3 border-white/20 border-t-white rounded-full animate-spin" />
                      ) : (
                        <>
                          <Sparkles className="w-5 h-5" />
                          Generate Professional Draft
                        </>
                      )}
                    </button>
                  </motion.div>
                ) : (
                  <motion.div
                    key="preview"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="space-y-6"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-black text-white flex items-center gap-2 uppercase tracking-widest">
                        <ChevronRight className="w-5 h-5 text-indigo-500" />
                        {isComparing ? 'Compare Drafts' : 'Review Draft'}
                      </h2>
                      <div className="flex items-center gap-2">
                        {isComparing && (
                          <span className="text-[9px] font-black text-emerald-400 uppercase tracking-widest bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">Optimized Result Ready</span>
                        )}
                        <div className="bg-indigo-500/10 px-3 py-1 rounded-full border border-indigo-500/20">
                          <p className="text-[9px] font-black text-indigo-400 uppercase tracking-widest">{tone} Tone</p>
                        </div>
                      </div>
                    </div>

                    <div className={`grid gap-6 ${isComparing ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                      {/* ORIGINAL DRAFT (When Comparing) */}
                      {isComparing && (
                        <motion.div 
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          className="bg-slate-950/30 border border-white/5 rounded-3xl p-6 space-y-4 opacity-60 hover:opacity-100 transition-opacity"
                        >
                          <div className="flex justify-between items-center pb-3 border-b border-white/5">
                            <p className="text-[8px] text-slate-500 font-black uppercase tracking-[0.2em]">Original Version</p>
                            <BookOpen className="w-3 h-3 text-slate-600" />
                          </div>
                          <div className="space-y-3">
                            <p className="text-xs font-bold text-slate-400 italic line-clamp-1">{previousDraft?.subject}</p>
                            <p className="text-xs text-slate-500 whitespace-pre-wrap leading-relaxed line-clamp-[12]">{previousDraft?.body}</p>
                          </div>
                          <button 
                            onClick={() => {
                              setDraft(previousDraft);
                              updateMetadata(previousDraft.metadata);
                              setIsComparing(false);
                            }}
                            className="w-full py-3 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white border border-white/10 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all"
                          >
                            Keep Original
                          </button>
                        </motion.div>
                      )}

                      {/* NEW / ACTIVE DRAFT */}
                      <motion.div 
                        layout
                        className={`bg-slate-950/60 border ${isComparing ? 'border-indigo-500/30 shadow-[0_0_50px_rgba(79,70,229,0.1)]' : 'border-white/5'} rounded-3xl p-7 space-y-5 shadow-inner`}
                      >
                        {isComparing && (
                          <div className="flex justify-between items-center pb-3 border-b border-indigo-500/10">
                            <p className="text-[8px] text-indigo-400 font-black uppercase tracking-[0.2em]">AI Optimized</p>
                            <Sparkles className="w-3 h-3 text-indigo-400" />
                          </div>
                        )}
                        <div className="pb-5 border-b border-white/5">
                          <div className="flex justify-between items-center mb-1">
                            <p className="text-[9px] text-slate-500 font-black uppercase tracking-[0.2em]">Subject</p>
                            <Edit3 className="w-3 h-3 text-slate-700" />
                          </div>
                          <input
                            type="text"
                            value={draft?.subject || ''}
                            onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                            className="w-full bg-transparent border-none p-0 focus:ring-0 text-sm font-bold text-slate-100 italic placeholder:text-slate-700"
                          />
                        </div>
                        <div className="relative">
                          <div className="flex justify-between items-center mb-1">
                            <p className="text-[9px] text-slate-500 font-black uppercase tracking-[0.2em]">Email Body</p>
                            <p className="text-[8px] text-slate-700 font-black uppercase italic">AI Refinement Active</p>
                          </div>
                          <textarea
                            value={draft?.body || ''}
                            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                            className="w-full bg-transparent border-none p-0 focus:ring-0 text-slate-300 whitespace-pre-wrap leading-relaxed text-sm min-h-[220px] max-h-80 overflow-y-auto pr-3 custom-scrollbar font-bold resize-none"
                          />
                        </div>

                        {/* Choice Control when Comparing */}
                        {isComparing && (
                          <button 
                            onClick={() => setIsComparing(false)}
                            className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500/50 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg transition-all active:scale-95"
                          >
                            Adopt Optimized Draft
                          </button>
                        )}

                        {/* Attachment List */}
                        {!isComparing && attachments.length > 0 && (
                          <div className="pt-4 border-t border-white/5 space-y-2">
                            <p className="text-[9px] text-slate-500 font-black uppercase tracking-[0.2em]">Attachments</p>
                            <div className="flex flex-wrap gap-2">
                              {attachments.map((file, idx) => (
                                <div key={idx} className="bg-white/5 border border-white/10 rounded-lg py-2 px-3 flex items-center gap-2 group">
                                  <Mail className="w-3 h-3 text-indigo-400" />
                                  <span className="text-[10px] font-bold text-slate-300 truncate max-w-[120px]">{file.name}</span>
                                  <button onClick={() => removeAttachment(idx)} className="text-slate-600 hover:text-rose-400 transition-colors">
                                    <LogOut className="w-3 h-3 rotate-180" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </motion.div>
                    </div>

                    {/* AI QUICK ACTIONS */}
                    {!isComparing && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        {[
                          { label: 'Make it Short', icon: <ChevronRight className="w-3 h-3" />, color: 'from-amber-400 to-orange-500' },
                          { label: 'Standard Medium', icon: <Edit3 className="w-3 h-3" />, color: 'from-blue-400 to-indigo-600' },
                          { label: 'Go Detail', icon: <Sparkles className="w-3 h-3" />, color: 'from-emerald-400 to-teal-600' },
                          { label: 'Fix Formatting', icon: <BookOpen className="w-3 h-3" />, color: 'from-violet-400 to-purple-600' }
                        ].map((action, idx) => (
                          <button
                            key={idx}
                            onClick={() => handleRefine(action.label)}
                            disabled={refining}
                            className="px-4 py-2 bg-slate-900 border border-white/5 hover:border-white/20 rounded-full flex items-center gap-2.5 transition-all group active:scale-95 shadow-lg overflow-hidden relative"
                          >
                            <div className={`absolute inset-0 bg-gradient-to-r ${action.color} opacity-0 group-hover:opacity-10 transition-opacity`} />
                            <span className="text-white/40 group-hover:text-white transition-colors">{action.icon}</span>
                            <span className="text-[10px] font-black text-slate-400 group-hover:text-white uppercase tracking-[0.1em] transition-colors">{action.label}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* AI REFINEMENT BOX */}
                    <div className="bg-indigo-500/5 border border-indigo-500/10 rounded-3xl p-5 space-y-4">
                      <div className="flex items-center gap-2 mb-1">
                        <Sparkles className="w-4 h-4 text-indigo-400" />
                        <label className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">
                          {refining ? `AGENT ${refinementStep?.toUpperCase()}...` : 'Infinite Refinement'}
                        </label>
                      </div>
                      <div className="flex gap-3">
                        <input
                          type="text"
                          value={refinementText}
                          onChange={(e) => setRefinementText(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleRefine()}
                          placeholder="Example: 'Make it longer' or 'Add CC for legal@company.com'"
                          className="flex-1 bg-slate-950/40 border border-slate-800/50 rounded-xl py-3 px-4 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 text-slate-200 placeholder:text-slate-700 font-bold text-xs"
                        />
                        <button
                          onClick={() => handleRefine()}
                          disabled={refining || !refinementText}
                          className="px-6 bg-indigo-600 hover:bg-indigo-500 text-white font-black rounded-xl transition-all active:scale-95 disabled:opacity-20 flex items-center justify-center"
                        >
                          {refining ? <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" /> : <ChevronRight className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex gap-4">
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white font-bold py-4 rounded-2.5xl border border-white/5 transition-all uppercase tracking-widest text-[10px] flex items-center justify-center gap-2"
                      >
                        <Mail className="w-4 h-4" />
                        Attach
                      </button>
                      <button
                        onClick={() => { setDraft(null); setRecipient(''); setCc(''); setBcc(''); setAttachments([]); setShowCcBcc(false); }}
                        className="flex-1 bg-rose-500/5 hover:bg-rose-500/10 text-rose-500/50 hover:text-rose-400 font-bold py-4 rounded-2.5xl border border-rose-500/10 transition-all uppercase tracking-widest text-[10px]"
                      >
                        Discard
                      </button>
                      <button
                        onClick={handleSend}
                        disabled={sending}
                        className="flex-[2.5] bg-white text-slate-950 hover:bg-slate-100 font-black py-4 rounded-2.5xl flex items-center justify-center gap-3 shadow-2xl transition-all active:scale-[0.98] disabled:opacity-20 uppercase tracking-widest text-[10px]"
                      >
                        {sending ? (
                          <div className="w-5 h-5 border-3 border-slate-900/20 border-t-slate-950 rounded-full animate-spin" />
                        ) : (
                          <>
                            <Send className="w-4 h-4" />
                            Dispatch via {user?.email.split('@')[0]}
                          </>
                        )}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Footer Status */}
            <div className="px-8 py-4 border-t border-white/5 flex items-center justify-center">
              {status ? (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-[11px] font-black text-emerald-400 uppercase tracking-[0.2em] flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  {status}
                </motion.p>
              ) : (
                <p className="text-[9px] text-slate-600 font-black uppercase tracking-[0.4em]">Standby for Mission</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* History Sidebar */}
      <AnimatePresence>
        {showHistory && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowHistory(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed top-0 right-0 h-full w-full max-w-md bg-slate-900/95 backdrop-blur-2xl border-l border-white/10 z-[101] p-8 shadow-2xl flex flex-col"
            >
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-3">
                  <BookOpen className="text-indigo-400 w-6 h-6" />
                  <h2 className="text-xl font-black text-white uppercase tracking-tighter">Mission Log</h2>
                </div>
                <button
                  onClick={() => setShowHistory(false)}
                  className="p-2 hover:bg-white/5 rounded-full transition-colors"
                >
                  <LogOut className="w-5 h-5 text-slate-500 rotate-180" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar space-y-4 pr-2">
                {history.length === 0 ? (
                  <div className="h-64 flex flex-col items-center justify-center text-slate-600 gap-4">
                    <Sparkles className="w-8 h-8 opacity-20" />
                    <p className="text-[10px] font-black uppercase tracking-widest text-center">No previous transmissions detected</p>
                  </div>
                ) : (
                  history.map((item) => (
                    <div
                      key={item.id}
                      className="group bg-white/5 border border-white/5 rounded-2xl p-5 hover:border-indigo-500/30 transition-all cursor-pointer"
                      onClick={() => {
                        setDraft({ subject: item.subject, body: item.body });
                        setRecipient(item.to);
                        setCc(item.cc || '');
                        setBcc(item.bcc || '');
                        setShowHistory(false);
                      }}
                    >
                      <div className="flex justify-between items-start mb-2">
                        <p className="text-[9px] font-black text-indigo-400 uppercase tracking-widest truncate max-w-[150px]">{item.to}</p>
                        <p className="text-[8px] text-slate-600 font-bold uppercase">{item.timestamp ? new Date(item.timestamp._seconds * 1000).toLocaleDateString() : 'Just now'}</p>
                      </div>
                      <h3 className="text-sm font-bold text-slate-200 mb-1 group-hover:text-white transition-colors line-clamp-1">{item.subject}</h3>
                      <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">{item.body}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-8 pt-6 border-t border-white/5">
                <p className="text-[9px] text-slate-600 font-black uppercase tracking-[0.3em] text-center italic">Infinite Intelligence Memory Core</p>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
