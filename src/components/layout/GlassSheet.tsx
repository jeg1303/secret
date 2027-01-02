import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}

/**
 * Silky iOS-style slide-up glass bottom sheet on mobile,
 * centered frosted modal on desktop.
 */
export default function GlassSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-md',
}: Props) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[280] bg-black/50 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
        >
          <motion.div
            className={`card w-full ${maxWidth} max-h-[88dvh] flex flex-col overflow-hidden rounded-t-[30px] sm:rounded-[28px] border-b-0 sm:border-b`}
            style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
            initial={{ y: 64, opacity: 0.6, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 64, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile grab handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1">
              <span className="w-10 h-1 rounded-full bg-white/30" />
            </div>

            {title && (
              <div className="flex items-center justify-between px-5 py-3 border-b border-glass flex-shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white truncate">{title}</h3>
                  {subtitle && <p className="text-[11px] text-white/45 truncate">{subtitle}</p>}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="glass-pill-btn w-8 h-8 rounded-full flex items-center justify-center text-white/75 flex-shrink-0"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
