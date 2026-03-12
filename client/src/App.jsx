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
  const [situation, setSituation] = useState('');
  const [tone, setTone] = useState('Professional');
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(null);

  const tones = [
    { name: 'Professional', icon: ShieldCheck, color: 'text-indigo-400' },
    { name: 'Urgent', icon: Zap, color: 'text-rose-400' },
    { name: 'Friendly', icon: Smile, color: 'text-emerald-400' },
    { name: 'Formal', icon: BookOpen, color: 'text-amber-400' }
  ];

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

  const handleGenerate = async () => {
    if (!situation) return;
    setLoading(true);
    try {
      const response = await axios.post('http://localhost:5001/api/generate-draft', {
        situation,
        tone,
        userName: user.displayName
      });
      setDraft(response.data);
      setLoading(false);
    } catch (error) {
      console.error(error);
      const errorMsg = error.response?.data?.status === 429
        ? 'AI Quota Exceeded. Please wait 1 minute and try again!'
        : 'Failed to generate draft. Check if server/API key is configured correctly.';
      alert(errorMsg);
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!accessToken) {
      alert('Please log in again to refresh permission.');
      return;
    }
    setSending(true);
    try {
      await axios.post('http://localhost:5001/api/send-email', {
        to: recipient,
        subject: draft.subject,
        body: draft.body,
        accessToken: accessToken
      });
      setSending(false);
      setStatus('Email sent successfully via your personal account!');
      setTimeout(() => setStatus(null), 3000);
      setDraft(null);
      setSituation('');
      setRecipient('');
    } catch (error) {
      console.error(error);
      const serverMsg = error.response?.data?.message;
      if (error.response?.status === 403 && serverMsg) {
        alert(serverMsg);
      } else {
        alert('Failed to send email. Ensure you enabled Gmail API in Google Cloud and added the "gmail.send" scope to your OAuth Consent screen/Firebase Auth.');
      }
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#020617] text-slate-200 flex flex-col items-center justify-center p-4 selection:bg-indigo-500/30 font-sans overflow-hidden">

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
            className="w-full max-w-2xl bg-slate-900/40 backdrop-blur-3xl border border-slate-800/50 rounded-[2.5rem] shadow-2xl overflow-hidden z-10"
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
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] ml-1">Recipient</label>
                      <div className="relative group">
                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-600 group-focus-within:text-indigo-400 transition-colors" />
                        <input
                          type="email"
                          value={recipient}
                          onChange={(e) => setRecipient(e.target.value)}
                          placeholder="Enter recipient email..."
                          className="w-full bg-slate-950/40 border border-slate-800/50 rounded-2xl py-4 pl-12 pr-4 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 transition-all text-slate-200 placeholder:text-slate-700 font-bold text-sm"
                        />
                      </div>
                    </div>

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
                          value={situation}
                          onChange={(e) => setSituation(e.target.value)}
                          placeholder="Example: Tell my project lead I'm running 30 mins late but will finish the report by EOD."
                          className="w-full bg-slate-950/40 border border-slate-800/50 rounded-[2rem] py-5 pl-12 pr-6 min-h-[140px] focus:outline-none focus:ring-1 focus:ring-violet-500/50 transition-all text-slate-200 placeholder:text-slate-700 resize-none font-bold text-sm leading-relaxed"
                        />
                      </div>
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
                        Review Draft
                      </h2>
                      <div className="flex items-center gap-2">
                        <div className="bg-indigo-500/10 px-3 py-1 rounded-full border border-indigo-500/20">
                          <p className="text-[9px] font-black text-indigo-400 uppercase tracking-widest">{tone} Tone</p>
                        </div>
                        {draft.body.includes('professional fallback draft') && (
                          <div className="bg-emerald-500/20 border border-emerald-500/40 px-3 py-1 rounded-full">
                            <p className="text-[9px] font-black text-emerald-400 uppercase tracking-widest">Smart Lite Mode</p>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="bg-slate-950/60 border border-white/5 rounded-3xl p-7 space-y-5 shadow-inner">
                      <div className="pb-5 border-b border-white/5">
                        <p className="text-[9px] text-slate-500 font-black uppercase tracking-[0.2em] mb-1">Subject</p>
                        <p className="text-sm font-bold text-slate-100 italic">"{draft.subject}"</p>
                      </div>
                      <div className="text-slate-300 whitespace-pre-wrap leading-relaxed text-sm max-h-60 overflow-y-auto pr-3 custom-scrollbar font-bold">
                        {draft.body}
                      </div>
                    </div>

                    <div className="flex gap-4">
                      <button
                        onClick={() => setDraft(null)}
                        className="flex-1 bg-slate-800/30 hover:bg-slate-800/60 text-slate-500 hover:text-slate-300 font-bold py-4 rounded-2.5xl border border-slate-800 transition-all uppercase tracking-widest text-[10px]"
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
    </div>
  );
}

export default App;
