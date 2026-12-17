import { motion } from 'framer-motion';
import { Mail, Send, Sparkles, ChevronRight, Edit3, BookOpen, X } from 'lucide-react';

// Draft review / compare / refine view with the send + discard actions.
export default function DraftPreview({
  draft, setDraft,
  isComparing, setIsComparing,
  previousDraft, updateMetadata,
  tone,
  refining, refinementStep, refinementText, setRefinementText, onRefine,
  attachments, removeAttachment, fileInputRef, handleFileChange,
  sending, onSend, onDiscard, user,
}) {
  const quickActions = [
    { label: 'Make it short', icon: <ChevronRight className="w-3.5 h-3.5" /> },
    { label: 'Standard medium', icon: <Edit3 className="w-3.5 h-3.5" /> },
    { label: 'Go detail', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { label: 'Fix formatting', icon: <BookOpen className="w-3.5 h-3.5" /> },
  ];

  return (
    <motion.div
      key="preview"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="space-y-5"
    >
      <input
        type="file"
        multiple
        className="hidden"
        ref={fileInputRef}
        onChange={handleFileChange}
      />

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-1.5">
          <ChevronRight className="w-4 h-4 text-neutral-400" />
          {isComparing ? 'Compare drafts' : 'Review draft'}
        </h2>
        <div className="flex items-center gap-2">
          {isComparing && (
            <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100">Optimized result ready</span>
          )}
          <div className="bg-neutral-100 px-2.5 py-1 rounded-full border border-neutral-200">
            <p className="text-xs font-medium text-neutral-500">{tone} tone</p>
          </div>
        </div>
      </div>

      <div className={`grid gap-4 ${isComparing ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
        {/* ORIGINAL DRAFT (When Comparing) */}
        {isComparing && (
          <motion.div
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            className="bg-neutral-50 border border-neutral-200 rounded-2xl p-5 space-y-4 opacity-70 hover:opacity-100 transition-opacity"
          >
            <div className="flex justify-between items-center pb-3 border-b border-neutral-200">
              <p className="text-xs text-neutral-400 font-medium">Original version</p>
              <BookOpen className="w-3.5 h-3.5 text-neutral-300" />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium text-neutral-600 line-clamp-1">{previousDraft?.subject}</p>
              <p className="text-sm text-neutral-500 whitespace-pre-wrap leading-relaxed line-clamp-[12]">{previousDraft?.body}</p>
            </div>
            <button
              onClick={() => {
                setDraft(previousDraft);
                updateMetadata(previousDraft.metadata);
                setIsComparing(false);
              }}
              className="w-full py-2.5 bg-white hover:bg-neutral-50 text-neutral-600 hover:text-neutral-900 border border-neutral-200 rounded-lg text-xs font-medium transition-all"
            >
              Keep original
            </button>
          </motion.div>
        )}

        {/* NEW / ACTIVE DRAFT */}
        <motion.div
          layout
          className={`bg-white border ${isComparing ? 'border-neutral-300 shadow-[0_8px_30px_rgba(0,0,0,0.06)]' : 'border-neutral-200'} rounded-2xl p-6 space-y-4`}
        >
          {isComparing && (
            <div className="flex justify-between items-center pb-3 border-b border-neutral-200">
              <p className="text-xs text-neutral-900 font-medium">AI optimized</p>
              <Sparkles className="w-3.5 h-3.5 text-neutral-900" />
            </div>
          )}
          <div className="pb-4 border-b border-neutral-200">
            <div className="flex justify-between items-center mb-1">
              <p className="text-xs text-neutral-400 font-medium">Subject</p>
              <Edit3 className="w-3 h-3 text-neutral-300" />
            </div>
            <input
              type="text"
              value={draft?.subject || ''}
              onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
              className="w-full bg-transparent border-none p-0 focus:ring-0 focus:outline-none text-sm font-medium text-neutral-900 placeholder:text-neutral-400"
            />
          </div>
          <div className="relative">
            <div className="flex justify-between items-center mb-1">
              <p className="text-xs text-neutral-400 font-medium">Email body</p>
              <p className="text-xs text-neutral-300">AI refinement active</p>
            </div>
            <textarea
              value={draft?.body || ''}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              className="w-full bg-transparent border-none p-0 focus:ring-0 focus:outline-none text-neutral-700 whitespace-pre-wrap leading-relaxed text-sm min-h-[220px] max-h-80 overflow-y-auto pr-3 custom-scrollbar resize-none"
            />
          </div>

          {/* Choice Control when Comparing */}
          {isComparing && (
            <button
              onClick={() => setIsComparing(false)}
              className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg text-xs font-medium shadow-sm transition-all active:scale-[0.98]"
            >
              Adopt optimized draft
            </button>
          )}

          {/* Attachment List */}
          {!isComparing && attachments.length > 0 && (
            <div className="pt-3 border-t border-neutral-200 space-y-2">
              <p className="text-xs text-neutral-400 font-medium">Attachments</p>
              <div className="flex flex-wrap gap-2">
                {attachments.map((file, idx) => (
                  <div key={idx} className="bg-neutral-100 border border-neutral-200 rounded-lg py-1.5 px-3 flex items-center gap-2 group">
                    <Mail className="w-3.5 h-3.5 text-neutral-500" />
                    <span className="text-xs font-medium text-neutral-700 truncate max-w-[120px]">{file.name}</span>
                    <button onClick={() => removeAttachment(idx)} className="text-neutral-400 hover:text-rose-500 transition-colors">
                      <X className="w-3.5 h-3.5" />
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
        <div className="flex flex-wrap gap-2">
          {quickActions.map((action, idx) => (
            <button
              key={idx}
              onClick={() => onRefine(action.label)}
              disabled={refining}
              className="px-3.5 py-2 bg-white border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 rounded-full flex items-center gap-2 transition-all active:scale-95 group"
            >
              <span className="text-neutral-400 group-hover:text-neutral-700 transition-colors">{action.icon}</span>
              <span className="text-xs font-medium text-neutral-500 group-hover:text-neutral-900 transition-colors">{action.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* AI REFINEMENT BOX */}
      <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-neutral-500" />
          <label className="text-xs font-medium text-neutral-600">
            {refining ? `Agent ${refinementStep ? refinementStep : ''}...` : 'Infinite refinement'}
          </label>
        </div>
        <div className="flex gap-2.5">
          <input
            type="text"
            value={refinementText}
            onChange={(e) => setRefinementText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onRefine()}
            placeholder="Example: 'Make it longer' or 'Add CC for legal@company.com'"
            className="flex-1 bg-white border border-neutral-200 rounded-xl py-2.5 px-3.5 focus:outline-none focus:border-neutral-400 focus:ring-4 focus:ring-neutral-900/5 text-neutral-900 placeholder:text-neutral-400 text-sm transition-all"
          />
          <button
            onClick={() => onRefine()}
            disabled={refining || !refinementText}
            className="px-5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl transition-all active:scale-95 disabled:opacity-30 flex items-center justify-center"
          >
            {refining ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <ChevronRight className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <div className="flex gap-3">
        <button
          onClick={() => fileInputRef.current?.click()}
          className="flex-1 bg-white hover:bg-neutral-50 text-neutral-600 hover:text-neutral-900 font-medium py-3 rounded-xl border border-neutral-200 transition-all text-sm flex items-center justify-center gap-2"
        >
          <Mail className="w-4 h-4" />
          Attach
        </button>
        <button
          onClick={onDiscard}
          className="flex-1 bg-white hover:bg-rose-50 text-neutral-500 hover:text-rose-500 font-medium py-3 rounded-xl border border-neutral-200 hover:border-rose-100 transition-all text-sm"
        >
          Discard
        </button>
        <button
          onClick={onSend}
          disabled={sending}
          className="flex-[2.5] bg-neutral-900 text-white hover:bg-neutral-800 font-medium py-3 rounded-xl flex items-center justify-center gap-2.5 shadow-sm transition-all active:scale-[0.98] disabled:opacity-30 text-sm"
        >
          {sending ? (
            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : (
            <>
              <Send className="w-4 h-4" />
              Dispatch via {user?.email.split('@')[0]}
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
}
