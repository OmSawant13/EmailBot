import { motion } from 'framer-motion';
import { Sparkles, BookOpen, X } from 'lucide-react';

// Slide-in "Mission Log" of previously sent emails.
export default function HistorySidebar({ history, onClose, onSelect }) {
  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-neutral-900/20 backdrop-blur-sm z-[100]"
      />
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', damping: 28, stiffness: 240 }}
        className="fixed top-0 right-0 h-full w-full max-w-md bg-white border-l border-neutral-200 z-[101] p-6 shadow-2xl flex flex-col"
      >
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <BookOpen className="text-neutral-500 w-5 h-5" />
            <h2 className="text-lg font-semibold text-neutral-900 tracking-tight">Mission Log</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-neutral-100 rounded-full transition-colors"
          >
            <X className="w-5 h-5 text-neutral-400" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar space-y-3 pr-1">
          {history.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-neutral-400 gap-3">
              <Sparkles className="w-7 h-7 text-neutral-300" />
              <p className="text-sm font-medium text-center">No previous transmissions detected</p>
            </div>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="group bg-neutral-50 border border-neutral-200 rounded-xl p-4 hover:border-neutral-300 hover:bg-white transition-all cursor-pointer"
                onClick={() => onSelect(item)}
              >
                <div className="flex justify-between items-start mb-1.5">
                  <p className="text-xs font-medium text-neutral-500 truncate max-w-[150px]">{item.to}</p>
                  <p className="text-xs text-neutral-400">{item.timestamp ? new Date(item.timestamp._seconds * 1000).toLocaleDateString() : 'Just now'}</p>
                </div>
                <h3 className="text-sm font-medium text-neutral-800 mb-1 group-hover:text-neutral-900 transition-colors line-clamp-1">{item.subject}</h3>
                <p className="text-sm text-neutral-500 line-clamp-2 leading-relaxed">{item.body}</p>
              </div>
            ))
          )}
        </div>

        <div className="mt-6 pt-5 border-t border-neutral-200">
          <p className="text-xs text-neutral-400 text-center">Infinite Intelligence Memory Core</p>
        </div>
      </motion.div>
    </>
  );
}
