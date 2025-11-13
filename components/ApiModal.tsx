import React, { useState } from 'react';
import { KeyRound, X } from 'lucide-react';

interface ApiModalProps {
  onClose: () => void;
  onSave: (geminiKey: string, stabilityKey: string) => void;
  initialGeminiKey?: string | null;
  initialStabilityKey?: string | null;
}

export const ApiModal: React.FC<ApiModalProps> = ({ onClose, onSave, initialGeminiKey, initialStabilityKey }) => {
  const [geminiKey, setGeminiKey] = useState(initialGeminiKey || '');
  const [stabilityKey, setStabilityKey] = useState(initialStabilityKey || '');

  const handleSave = () => {
    onSave(geminiKey, stabilityKey);
    onClose();
  };

  return (
    <div 
      className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div 
        className="bg-gray-800 border border-gray-700 rounded-xl shadow-2xl w-full max-w-lg flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h2 className="text-xl font-bold text-gray-100 flex items-center gap-2">
            <KeyRound className="w-6 h-6 text-primary-400" />
            Quản lý API Keys
          </h2>
          <button 
            onClick={onClose} 
            className="p-1.5 rounded-full text-gray-400 hover:bg-gray-700 hover:text-white transition-colors"
          >
            <X size={24} />
          </button>
        </div>
        <div className="p-6 flex flex-col gap-6">
          <div>
            <label htmlFor="gemini-key" className="text-md font-semibold text-gray-300 mb-2 block">
              API Key của Google Gemini <span className="text-red-400">*</span>
            </label>
            <input
              id="gemini-key"
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="Nhập API Key của Google Gemini"
              className="w-full p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
            />
            <p className="text-xs text-gray-500 mt-1">Bắt buộc để tạo câu lệnh và hình ảnh.</p>
          </div>
          <div>
            <label htmlFor="stability-key" className="text-md font-semibold text-gray-300 mb-2 block">
              API Key của Stability AI
            </label>
            <input
              id="stability-key"
              type="password"
              value={stabilityKey}
              onChange={(e) => setStabilityKey(e.target.value)}
              placeholder="Nhập API Key của Stability AI"
              className="w-full p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
            />
            <p className="text-xs text-gray-500 mt-1">Tùy chọn. Dùng làm phương án dự phòng nếu câu lệnh bị Google chặn.</p>
          </div>
          <button
            onClick={handleSave}
            disabled={!geminiKey.trim()}
            className="w-full py-3 px-6 text-lg font-bold text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-transform transform active:scale-95 disabled:bg-gray-600 disabled:cursor-not-allowed"
          >
            Lưu Keys
          </button>
        </div>
      </div>
    </div>
  );
};