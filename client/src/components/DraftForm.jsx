import { motion, AnimatePresence } from 'framer-motion';
import { Mail, Sparkles, Edit3, BookOpen, X } from 'lucide-react';

// The "compose" form: recipient, CC/BCC, situation, tone, context docs, generate.
export default function DraftForm({
  recipient, setRecipient,
  showCcBcc, setShowCcBcc,
  cc, setCc, bcc, setBcc,
  situation, setSituation,
  tone, setTone, tones,
  contextInputRef, handleContextChange,
  contextFiles, removeContext,
  loading, onGenerate,
}) {
  const inputBase = "w-full bg-white border border-neutral-200 rounded-xl focus:outline-none focus:border-neutral-400 focus:ring-4 focus:ring-neutral-900/5 transition-all text-neutral-900 placeholder:text-neutral-400";

  return (
    <motion.div
      key="input-form"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="space-y-5"
    >
      <input
        type="file"
        multiple
        accept=".pdf,.txt"
        className="hidden"
        ref={contextInputRef}
        onChange={handleContextChange}
      />

      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-neutral-500">Recipient</label>
        <button
          onClick={() => setShowCcBcc(!showCcBcc)}
          className="text-xs font-medium text-neutral-500 hover:text-neutral-900 transition-colors"
        >
          {showCcBcc ? '− Hide CC/BCC' : '+ Add CC/BCC'}
        </button>
      </div>
      <div className="relative group">
        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 group-focus-within:text-neutral-600 transition-colors" />
        <input
          type="email"
          value={recipient || ''}
          onChange={(e) => setRecipient(e.target.value)}
          placeholder="primary@example.com"
          className={`${inputBase} py-3 pl-10 pr-4 text-sm`}
        />
      </div>

      <AnimatePresence>
        {showCcBcc && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-500">CC</label>
                <input
                  type="text"
                  value={cc || ''}
                  onChange={(e) => setCc(e.target.value)}
                  placeholder="cc@example.com"
                  className={`${inputBase} py-2.5 px-3.5 text-sm`}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-500">BCC</label>
                <input
                  type="text"
                  value={bcc || ''}
                  onChange={(e) => setBcc(e.target.value)}
                  placeholder="bcc@example.com"
                  className={`${inputBase} py-2.5 px-3.5 text-sm`}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="space-y-2">
        <div className="flex justify-between items-center">
          <label className="text-xs font-medium text-neutral-500">The situation</label>
          <div className="flex gap-1">
            {tones.map((t) => (
              <button
                key={t.name}
                onClick={() => setTone(t.name)}
                className={`p-1.5 rounded-lg border transition-all ${tone === t.name ? 'bg-neutral-900 border-neutral-900' : 'bg-white border-neutral-200 hover:border-neutral-300'}`}
                title={t.name}
              >
                <t.icon className={`w-3.5 h-3.5 ${tone === t.name ? 'text-white' : 'text-neutral-400'}`} />
              </button>
            ))}
          </div>
        </div>
        <div className="relative group">
          <div className="absolute left-3.5 top-3.5">
            <Edit3 className="w-4 h-4 text-neutral-400 group-focus-within:text-neutral-600 transition-colors" />
          </div>
          <textarea
            value={situation || ''}
            onChange={(e) => setSituation(e.target.value)}
            placeholder="Example: Tell my project lead I'm running 30 mins late but will finish the report by EOD."
            className={`${inputBase} py-3.5 pl-10 pr-4 min-h-[130px] resize-none text-sm leading-relaxed`}
          />
        </div>
      </div>

      {/* Context Documents */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-neutral-500">Context documents (PDF/TXT)</label>
          <button
            onClick={() => contextInputRef.current?.click()}
            className="text-xs font-medium text-neutral-500 hover:text-neutral-900 transition-colors"
          >
            + Upload context
          </button>
        </div>

        {contextFiles.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {contextFiles.map((file, idx) => (
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                key={idx}
                className="bg-neutral-100 border border-neutral-200 rounded-lg px-3 py-1.5 flex items-center gap-2"
              >
                <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
                <span className="text-xs font-medium text-neutral-700">{file.name}</span>
                <button onClick={() => removeContext(idx)} className="text-neutral-400 hover:text-rose-500 transition-colors">
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            ))}
          </div>
        ) : (
          <div
            onClick={() => contextInputRef.current?.click()}
            className="border border-dashed border-neutral-300 rounded-2xl py-8 flex flex-col items-center justify-center gap-2 cursor-pointer hover:bg-neutral-50 transition-all group"
          >
            <BookOpen className="w-5 h-5 text-neutral-300 group-hover:text-neutral-500 transition-colors" />
            <p className="text-xs font-medium text-neutral-400 group-hover:text-neutral-500">No context documents added</p>
          </div>
        )}
      </div>

      <button
        onClick={onGenerate}
        disabled={loading || !situation}
        className="w-full h-13 py-3.5 bg-neutral-900 hover:bg-neutral-800 text-white font-medium rounded-xl shadow-sm flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] disabled:opacity-30 text-sm"
      >
        {loading ? (
          <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
        ) : (
          <>
            <Sparkles className="w-4 h-4" />
            Generate professional draft
          </>
        )}
      </button>
    </motion.div>
  );
}
