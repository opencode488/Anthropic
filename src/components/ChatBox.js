'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  ArrowUp,
  Square,
  PenLine,
  GraduationCap,
  Code2,
  Lightbulb,
  FileText,
  X,
  Copy,
  Check,
  RotateCcw,
  Pencil,
  Paperclip,
  Brain,
  SlidersHorizontal,
  ChevronRight,
  Download,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  Shuffle,
  Trash2,
} from 'lucide-react';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import UploadModal from '@/components/UploadModal';
import AnthropicLogo from '@/components/AnthropicLogo';
import { formatModelDisplayName, MEMBER_MODEL_NAME } from '@/lib/modelSelection';
import { downloadDocument } from '@/lib/documentExport';
import { isOfficeFile, parseOfficeFileToText } from '@/lib/fileImport';
import { saveCacheItem } from '@/lib/cacheStorage';
import { extractArtifactsFromMessages } from '@/lib/artifacts';
import {
  BUILTIN_PROMPT_TEMPLATES,
  loadCustomPromptTemplates,
  saveCustomPromptTemplates,
} from '@/lib/promptTemplates';

function stripMarkdownForSpeech(text) {
  return stripThinkingTags(text)
    .replace(/```[\s\S]*?```/g, ' blok kode atau dokumen. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^[#>*\-\d.)\s]+/gm, '')
    .replace(/[*_~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripThinkingTags(text) {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/<think>[\s\S]*$/g, '')
    .trim();
}

const MAX_ATTACHMENTS = 5;
const MAX_FILE_MB = 25;
const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
const MAX_TEXT_CHARS = 80000;
const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'csv', 'tsv', 'js', 'jsx', 'mjs', 'cjs',
  'ts', 'tsx', 'py', 'html', 'htm', 'css', 'scss', 'xml', 'yaml', 'yml',
  'log', 'sql', 'sh', 'bash', 'zsh', 'env', 'toml', 'ini', 'cfg', 'conf',
  'java', 'kt', 'go', 'rs', 'c', 'h', 'cpp', 'hpp', 'cs', 'php', 'rb', 'swift',
]);

const SUGGESTION_CHIPS = [
  {
    label: 'Buat Web',
    icon: Code2,
    prompt: 'Buatkan halaman web lengkap (HTML/CSS/JS) yang modern dan responsif untuk ',
  },
  {
    label: 'Dokumen PDF',
    icon: FileText,
    prompt: 'Buatkan dokumen lengkap dalam format PDF tentang ',
  },
  {
    label: 'Word (.docx)',
    icon: PenLine,
    prompt: 'Buatkan dokumen/proposal profesional dalam format Word (.docx) tentang ',
  },
  {
    label: 'Excel (.xlsx)',
    icon: GraduationCap,
    prompt: 'Buatkan tabel data rapi dalam format Excel (.xlsx) untuk ',
  },
  {
    label: 'Jelaskan',
    icon: Lightbulb,
    prompt: 'Jelaskan langkah demi langkah secara jelas dan terstruktur tentang ',
  },
];

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isTextFile(file) {
  if (file.type.startsWith('text/')) return true;
  if (
    file.type === 'application/json' ||
    file.type === 'application/xml' ||
    file.type === 'application/javascript'
  ) {
    return true;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return TEXT_EXTENSIONS.has(ext);
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function prepareImageDataUrl(file) {
  const rawUrl = await readAsDataURL(file);
  const compressible = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
  if (!compressible || file.size <= 350 * 1024) {
    return rawUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      if (scale === 1 && file.size <= 500 * 1024) {
        resolve(rawUrl);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      resolve(canvas.toDataURL(outType, 0.85));
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}

function buildMessageApiContent(msg) {
  const attachments = msg.attachments || [];
  if (attachments.length === 0) {
    return msg.content;
  }

  const textFiles = attachments.filter((a) => a.kind === 'text');
  const mediaFiles = attachments.filter((a) => a.kind === 'image' || a.kind === 'pdf');

  const textSections = [];
  if (msg.content) {
    textSections.push(msg.content);
  }
  for (const tf of textFiles) {
    textSections.push(`[Attached file: ${tf.name}]\n\`\`\`\n${tf.textContent}\n\`\`\``);
  }
  const combinedText = textSections.join('\n\n');

  if (mediaFiles.length === 0) {
    return combinedText;
  }

  const parts = [];
  if (combinedText) {
    parts.push({ type: 'text', text: combinedText });
  } else {
    parts.push({ type: 'text', text: 'Please analyze the attached file(s).' });
  }

  for (const mf of mediaFiles) {
    if (mf.kind === 'image') {
      parts.push({
        type: 'image_url',
        image_url: { url: mf.dataUrl },
      });
    } else if (mf.kind === 'pdf') {
      parts.push({
        type: 'file',
        file: {
          filename: mf.name,
          file_data: mf.dataUrl,
        },
      });
    }
  }

  return parts;
}

/**
 * Minimalist chat workspace with Markdown rendering, file uploads, stop/edit/regenerate controls, and per-model tracking.
 */
export default function ChatBox({
  provider,
  model,
  isMember = false,
  availableModels = [],
  messages,
  onMessagesChange,
  onPersistMessages,
  onNewChat,
  onMemoryUpdated,
  onQuotaUpdated,
  onSwitchModel,
  settings,
  onUpdateSettings,
  onOpenSettings,
  onOpenWorkspace = null,
  onAutoOpenArtifact = null,
  onStreamingChange = null,
  activeArtifactId = null,
  authInfo = null,
}) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [uploadError, setUploadError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [mode, setMode] = useState('chat');
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [exportingKey, setExportingKey] = useState('');
  const [editingIdx, setEditingIdx] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [customTemplates, setCustomTemplates] = useState(() => loadCustomPromptTemplates());
  const [newTemplateLabel, setNewTemplateLabel] = useState('');
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState(null);
  const [retryModelIdx, setRetryModelIdx] = useState(null);

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const plusMenuRef = useRef(null);
  const templatesMenuRef = useRef(null);
  const retryMenuRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
      }
      try {
        if (typeof window !== 'undefined' && window.speechSynthesis) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore speech synthesis cleanup errors
      }
    };
  }, []);

  useEffect(() => {
    function handleOutsidePlusMenu(e) {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target)) {
        setPlusMenuOpen(false);
      }
      if (templatesMenuRef.current && !templatesMenuRef.current.contains(e.target)) {
        setTemplatesOpen(false);
      }
      if (retryMenuRef.current && !retryMenuRef.current.contains(e.target)) {
        setRetryModelIdx(null);
      }
    }
    document.addEventListener('pointerdown', handleOutsidePlusMenu);
    return () => document.removeEventListener('pointerdown', handleOutsidePlusMenu);
  }, []);

  useEffect(() => {
    function handleShortcut(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        setPlusMenuOpen(false);
        setUploadModalOpen(true);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: isLoading ? 'auto' : 'smooth' });
  }, [messages, isLoading]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const processFiles = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    setUploadError('');
    const remainingSlots = MAX_ATTACHMENTS - attachments.length;
    if (remainingSlots <= 0) {
      setUploadError(`Maximum ${MAX_ATTACHMENTS} files per message.`);
      return;
    }

    const selected = incoming.slice(0, remainingSlots);
    if (incoming.length > remainingSlots) {
      setUploadError(`Only ${remainingSlots} more file(s) allowed (max ${MAX_ATTACHMENTS}).`);
    }

    const added = [];
    for (const file of selected) {
      if (file.size > MAX_FILE_BYTES) {
        setUploadError(`${file.name} melebihi batas maksimal ${MAX_FILE_MB} MB per file.`);
        continue;
      }

      const id = `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      if (file.type.startsWith('image/')) {
        const dataUrl = await prepareImageDataUrl(file);
        added.push({
          id,
          kind: 'image',
          name: file.name,
          size: file.size,
          dataUrl,
        });
      } else if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const dataUrl = await readAsDataURL(file);
        added.push({
          id,
          kind: 'pdf',
          name: file.name,
          size: file.size,
          dataUrl,
        });
      } else if (isOfficeFile(file)) {
        try {
          const textContent = await parseOfficeFileToText(file, MAX_TEXT_CHARS);
          added.push({
            id,
            kind: 'text',
            name: file.name,
            size: file.size,
            textContent,
          });
        } catch (err) {
          setUploadError(err?.message || `Gagal membaca ${file.name}.`);
        }
      } else if (isTextFile(file)) {
        const rawText = await file.text();
        const textContent =
          rawText.length > MAX_TEXT_CHARS
            ? `${rawText.slice(0, MAX_TEXT_CHARS)}\n\n[Truncated at ${MAX_TEXT_CHARS} characters]`
            : rawText;
        added.push({
          id,
          kind: 'text',
          name: file.name,
          size: file.size,
          textContent,
        });
      } else {
        setUploadError(`Unsupported file: ${file.name}. Upload images, PDF, Word (.docx), Excel (.xlsx), or text/code files.`);
      }
    }

    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
      const cacheUserId = authInfo?.userId || 'default';
      const cacheLimitMb = authInfo?.storageLimitMb || 100;
      for (const att of added) {
        const ext = att.name?.split('.').pop()?.toUpperCase() || att.kind.toUpperCase();
        saveCacheItem(
          cacheUserId,
          {
            id: `upload-${cacheUserId}-${att.name}-${att.size}`,
            category: 'upload',
            kind: att.kind,
            name: att.name,
            subtitle: ext,
            size: att.size,
            ...(att.dataUrl ? { dataUrl: att.dataUrl } : {}),
            ...(att.textContent ? { textContent: att.textContent } : {}),
          },
          cacheLimitMb
        );
      }
    }
  };

  const handleFileChange = async (e) => {
    await processFiles(e.target.files);
    e.target.value = '';
    setUploadModalOpen(false);
  };

  const handleSelectRecentFile = (recentFile) => {
    setUploadError('');
    if (attachments.length >= MAX_ATTACHMENTS) {
      setUploadError(`Maximum ${MAX_ATTACHMENTS} files per message.`);
      return;
    }
    const id = `${recentFile.name}-${recentFile.size || 0}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setAttachments((prev) => [
      ...prev,
      {
        id,
        kind: recentFile.kind,
        name: recentFile.name,
        size: recentFile.size || 0,
        ...(recentFile.dataUrl ? { dataUrl: recentFile.dataUrl } : {}),
        ...(recentFile.textContent ? { textContent: recentFile.textContent } : {}),
      },
    ]);
    setUploadModalOpen(false);
  };

  const handlePaste = async (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length > 0) {
      e.preventDefault();
      await processFiles(files);
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      await processFiles(e.dataTransfer.files);
    }
  };

  const removeAttachment = (id) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
    setUploadError('');
  };

  const handleStop = () => {
    abortControllerRef.current?.abort();
  };

  const streamConversation = async (historyMessages, overrideTarget = null) => {
    const activeProvider = overrideTarget?.provider || provider;
    const activeModel = overrideTarget?.model || model;
    if (!activeProvider || !activeModel || isLoading) return;

    onMessagesChange([
      ...historyMessages,
      { role: 'assistant', content: '', model: activeModel },
    ]);
    onPersistMessages?.(historyMessages, { provider: activeProvider, model: activeModel });
    setIsLoading(true);
    onStreamingChange?.(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const priorMessages = historyMessages.slice(0, -1);
    const previousModels = Array.from(
      new Set(
        priorMessages
          .filter((m) => m.role === 'assistant' && m.model && m.model !== activeModel)
          .map((m) => m.model)
      )
    );

    const systemParts = [];
    if (mode === 'code') {
      systemParts.push('Focus on concise, accurate technical and coding solutions.');
    }
    if (previousModels.length > 0) {
      systemParts.push(
        `You are now responding as model "${activeModel}". Earlier assistant messages in this conversation were generated by a different model (${previousModels.join(', ')}). Do not adopt the identity or persona of any earlier model; answer strictly as ${activeModel}.`
      );
    }

    const apiMessages = historyMessages.map((msg) => ({
      role: msg.role,
      content: buildMessageApiContent(msg),
    }));
    const payloadMessages =
      systemParts.length > 0
        ? [{ role: 'system', content: systemParts.join('\n\n') }, ...apiMessages]
        : apiMessages;

    let accumulatedText = '';

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          provider: activeProvider.toLowerCase(),
          model: activeModel,
          messages: payloadMessages,
        }),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => null);
        throw new Error(errJson?.error || `HTTP ${response.status}`);
      }

      const usedHdr = response.headers.get('X-Quota-Used');
      const limitHdr = response.headers.get('X-Quota-Limit');
      const remHdr = response.headers.get('X-Quota-Remaining');
      if (usedHdr !== null && limitHdr !== null && remHdr !== null) {
        onQuotaUpdated?.({
          unlimited: false,
          used: Number(usedHdr),
          limit: Number(limitHdr),
          remaining: Number(remHdr),
        });
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let autoOpenedWorkspace = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        const textChunk = decoder.decode(value, { stream: true });
        accumulatedText += textChunk;
        if (
          !autoOpenedWorkspace &&
          /```[a-zA-Z0-9_+-]*[ \t]*\n/.test(accumulatedText)
        ) {
          autoOpenedWorkspace = true;
          if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
            onAutoOpenArtifact?.(historyMessages.length);
          }
        }
        onMessagesChange((prev) => {
          const updated = [...prev];
          const lastIndex = updated.length - 1;
          if (lastIndex >= 0 && updated[lastIndex]?.role === 'assistant') {
            updated[lastIndex] = {
              ...updated[lastIndex],
              content: updated[lastIndex].content + textChunk,
            };
          }
          return updated;
        });
      }

      const completedMessages = [
        ...historyMessages,
        { role: 'assistant', content: accumulatedText, model: activeModel },
      ];
      await onPersistMessages?.(completedMessages, {
        provider: activeProvider,
        model: activeModel,
      });
      onMemoryUpdated?.();

      const generated = extractArtifactsFromMessages(
        [{ role: 'assistant', content: accumulatedText }],
        false
      );
      if (generated.length > 0) {
        const cacheUserId = authInfo?.userId || 'default';
        const cacheLimitMb = authInfo?.storageLimitMb || 100;
        generated.forEach((art) => {
          saveCacheItem(
            cacheUserId,
            {
              id: `art-${cacheUserId}-${art.title}-${art.code.length}`,
              category:
                art.kind === 'web' || art.kind === 'mermaid' || art.kind === 'chart'
                  ? 'design'
                  : art.kind === 'document'
                    ? 'document'
                    : 'code',
              kind: art.kind,
              name: art.title,
              subtitle: art.subtitle,
              size: new Blob([art.code || '']).size,
              textContent: art.code,
            },
            cacheLimitMb
          );
        });
      }
    } catch (error) {
      if (error?.name === 'AbortError') {
        const partial = accumulatedText
          ? `${accumulatedText}\n\n_[Stopped]_`
          : '_[Stopped]_';
        const stoppedMessages = [
          ...historyMessages,
          { role: 'assistant', content: partial, model: activeModel },
        ];
        onMessagesChange(stoppedMessages);
        await onPersistMessages?.(stoppedMessages, {
          provider: activeProvider,
          model: activeModel,
        });
      } else {
        console.error('Chat error:', error);
        const errorMessages = [
          ...historyMessages,
          { role: 'assistant', content: `[Error: ${error.message}]`, model: activeModel },
        ];
        onMessagesChange(errorMessages);
        await onPersistMessages?.(errorMessages, {
          provider: activeProvider,
          model: activeModel,
        });
      }
    } finally {
      abortControllerRef.current = null;
      setIsLoading(false);
      onStreamingChange?.(false);
    }
  };

  const sendPrompt = async (textToSend) => {
    const trimmed = textToSend.trim();
    if ((!trimmed && attachments.length === 0) || !provider || !model || isLoading) return;

    const userMessage = {
      role: 'user',
      content: trimmed,
      attachments,
    };
    setInput('');
    setAttachments([]);
    setUploadError('');
    setEditingIdx(null);

    await streamConversation([...messages, userMessage]);
  };

  const handleRegenerate = async (assistantIndex, overrideTarget = null) => {
    if (isLoading) return;
    const baseHistory = messages.slice(0, assistantIndex);
    if (baseHistory.length === 0) return;
    setRetryModelIdx(null);
    if (overrideTarget) {
      onSwitchModel?.(overrideTarget.provider, overrideTarget.model);
    }
    await streamConversation(baseHistory, overrideTarget);
  };

  const handleSpeakReply = (index, content) => {
    setUploadError('');
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      setUploadError('Browser ini belum mendukung Text-to-Speech.');
      return;
    }

    if (speakingIdx === index) {
      window.speechSynthesis.cancel();
      setSpeakingIdx(null);
      return;
    }

    const spokenText = stripMarkdownForSpeech(content);
    if (!spokenText) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spokenText.slice(0, 4000));
    utterance.lang = settings?.language === 'en' ? 'en-US' : 'id-ID';
    utterance.rate = 1.02;
    utterance.onend = () => setSpeakingIdx((curr) => (curr === index ? null : curr));
    utterance.onerror = () => setSpeakingIdx((curr) => (curr === index ? null : curr));
    setSpeakingIdx(index);
    window.speechSynthesis.speak(utterance);
  };

  const handleSaveCustomTemplate = () => {
    const promptVal = input.trim();
    const labelVal = newTemplateLabel.trim().slice(0, 48);
    if (!promptVal || !labelVal) return;
    const next = [
      { id: `custom-${Date.now()}`, label: labelVal, prompt: promptVal },
      ...customTemplates,
    ].slice(0, 20);
    setCustomTemplates(next);
    saveCustomPromptTemplates(next);
    setNewTemplateLabel('');
  };

  const handleDeleteCustomTemplate = (id) => {
    const next = customTemplates.filter((t) => t.id !== id);
    setCustomTemplates(next);
    saveCustomPromptTemplates(next);
  };

  const handleStartEdit = (index, content) => {
    if (isLoading) return;
    setEditingIdx(index);
    setEditingText(content || '');
  };

  const handleSaveEdit = async (index) => {
    const trimmed = editingText.trim();
    const targetMsg = messages[index];
    if ((!trimmed && !targetMsg?.attachments?.length) || isLoading) return;

    const updatedUserMsg = {
      ...targetMsg,
      content: trimmed,
    };
    const nextHistory = [...messages.slice(0, index), updatedUserMsg];
    setEditingIdx(null);
    setEditingText('');
    await streamConversation(nextHistory);
  };

  const handleCopyMessage = async (index, content) => {
    try {
      await navigator.clipboard.writeText(stripThinkingTags(content));
      setCopiedIdx(index);
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleExportReply = async (index, content, format) => {
    const key = `${index}:${format}`;
    if (exportingKey) return;
    setExportingKey(key);
    try {
      const clean = stripThinkingTags(content);
      const firstLine = clean.split('\n').find((l) => l.trim()) || 'Ringkasan AI';
      const title = firstLine.replace(/^#+\s*/, '').slice(0, 60);
      await downloadDocument({
        filename: `response-${index + 1}.${format}`,
        format,
        title,
        content: clean,
      });
    } catch (err) {
      console.error('Export reply failed:', err);
    } finally {
      setExportingKey('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading) {
      handleStop();
      return;
    }
    await sendPrompt(input);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isLoading) {
        sendPrompt(input);
      }
    }
  };

  const handleChipClick = (prompt) => {
    setInput(prompt);
    textareaRef.current?.focus();
  };

  const handleToggleVoice = () => {
    setUploadError('');
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      setIsListening(false);
      return;
    }

    const SpeechRecognitionCtor =
      typeof window !== 'undefined'
        ? window.SpeechRecognition || window.webkitSpeechRecognition
        : null;

    if (!SpeechRecognitionCtor) {
      setUploadError('Browser ini belum mendukung dikte suara. Gunakan Chrome, Edge, atau Safari.');
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = settings?.language === 'en' ? 'en-US' : 'id-ID';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        const transcript = Array.from(event.results || [])
          .map((res) => res[0]?.transcript || '')
          .join(' ')
          .trim();
        if (transcript) {
          setInput((prev) => {
            const base = prev.trimEnd();
            return base ? `${base} ${transcript}` : transcript;
          });
        }
      };

      recognition.onerror = (event) => {
        if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
          setUploadError('Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser.');
        } else if (event?.error && event.error !== 'aborted' && event.error !== 'no-speech') {
          setUploadError(`Gagal merekam suara (${event.error}).`);
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        textareaRef.current?.focus();
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setUploadError('Tidak dapat memulai input suara di browser ini.');
    }
  };

  const canSend =
    (Boolean(input.trim()) || attachments.length > 0) && Boolean(provider && model);

  const composer = (
    <form className="composer-wrapper" onSubmit={handleSubmit}>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,application/pdf,text/*,.docx,.xlsx,.xls,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,.md,.json,.csv,.js,.jsx,.ts,.tsx,.py,.html,.css,.xml,.yaml,.yml,.log,.sql,.sh"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      <div
        className={`composer-card ${isDragging ? 'drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        {attachments.length > 0 && (
          <div className="attachment-strip">
            {attachments.map((att) => (
              <div key={att.id} className="attachment-card" title={att.name}>
                {att.kind === 'image' ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={att.dataUrl}
                    alt={att.name}
                    className="attachment-thumb"
                  />
                ) : (
                  <div className="attachment-file-info">
                    <FileText size={15} style={{ color: 'var(--accent-coral)', flexShrink: 0 }} />
                    <div className="attachment-file-meta">
                      <span className="attachment-file-name">{att.name}</span>
                      <span className="attachment-file-size">{formatBytes(att.size)}</span>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  className="attachment-remove-btn"
                  onClick={() => removeAttachment(att.id)}
                  aria-label={`Remove ${att.name}`}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {uploadError && <div className="upload-error-hint">{uploadError}</div>}

        <textarea
          ref={textareaRef}
          rows={2}
          className="composer-textarea"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder={
            model
              ? 'Tanyakan apa saja...'
              : 'Memuat daftar model...'
          }
          disabled={isLoading}
        />

        <div className="composer-toolbar">
          <div className="composer-toolbar-left">
            <div className="plus-menu-wrapper" ref={plusMenuRef}>
              <button
                type="button"
                className={`composer-icon-btn ${plusMenuOpen ? 'active' : ''}`}
                onClick={() => setPlusMenuOpen((prev) => !prev)}
                disabled={isLoading}
                title="Add files, tools, and memory"
                aria-label="Open attachments and tools menu"
                aria-expanded={plusMenuOpen}
              >
                <Plus size={17} />
              </button>

              {plusMenuOpen && (
                <div
                  className={`plus-menu-popover ${messages.length > 0 ? 'up' : ''}`}
                  role="menu"
                >
                  <button
                    type="button"
                    className="plus-menu-item"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      setUploadModalOpen(true);
                    }}
                  >
                    <span className="plus-menu-left">
                      <Paperclip size={15} />
                      <span>Upload or add files</span>
                    </span>
                    <span className="plus-menu-shortcut">Ctrl+U</span>
                  </button>

                  <div className="plus-menu-divider" />

                  <button
                    type="button"
                    className="plus-menu-item"
                    onClick={() => {
                      onUpdateSettings?.({ memoryEnabled: !settings?.memoryEnabled });
                    }}
                  >
                    <span className="plus-menu-left">
                      <Brain size={15} />
                      <span>Memory</span>
                    </span>
                    {settings?.memoryEnabled && (
                      <Check size={15} className="plus-menu-check" />
                    )}
                  </button>

                  <div className="plus-menu-divider" />

                  <button
                    type="button"
                    className="plus-menu-item"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onOpenSettings?.();
                    }}
                  >
                    <span className="plus-menu-left">
                      <SlidersHorizontal size={15} />
                      <span>Settings &amp; Memory</span>
                    </span>
                    <ChevronRight size={14} style={{ color: 'var(--text-muted)' }} />
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="composer-upload-pill"
              onClick={() => {
                setPlusMenuOpen(false);
                setTemplatesOpen(false);
                setUploadModalOpen(true);
              }}
              disabled={isLoading}
              title="Unggah gambar, PDF, atau file teks"
            >
              <Paperclip size={13} />
              <span>Unggah File</span>
            </button>

            <div className="plus-menu-wrapper" ref={templatesMenuRef}>
              <button
                type="button"
                className={`composer-upload-pill ${templatesOpen ? 'active' : ''}`}
                onClick={() => {
                  setPlusMenuOpen(false);
                  setTemplatesOpen((prev) => !prev);
                }}
                disabled={isLoading}
                title="Template prompt cepat"
                aria-expanded={templatesOpen}
              >
                <Sparkles size={13} />
                <span>Prompt</span>
              </button>

              {templatesOpen && (
                <div className="plus-menu-popover prompt-template-popover" role="menu">
                  <div className="template-popover-header">Template Prompt</div>
                  {input.trim() && (
                    <div className="template-save-box">
                      <input
                        type="text"
                        className="template-save-input"
                        value={newTemplateLabel}
                        onChange={(e) => setNewTemplateLabel(e.target.value)}
                        placeholder="Nama template dari teks saat ini..."
                        maxLength={48}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveCustomTemplate();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="template-save-btn"
                        onClick={handleSaveCustomTemplate}
                        disabled={!newTemplateLabel.trim()}
                      >
                        Simpan
                      </button>
                    </div>
                  )}

                  <div className="template-list-scroll">
                    {customTemplates.length > 0 && (
                      <>
                        <div className="template-section-label">Tersimpan</div>
                        {customTemplates.map((tpl) => (
                          <div key={tpl.id} className="template-item-row">
                            <button
                              type="button"
                              className="template-item-btn"
                              onClick={() => {
                                setInput(tpl.prompt);
                                setTemplatesOpen(false);
                                textareaRef.current?.focus();
                              }}
                            >
                              {tpl.label}
                            </button>
                            <button
                              type="button"
                              className="template-del-btn"
                              onClick={() => handleDeleteCustomTemplate(tpl.id)}
                              title="Hapus template"
                              aria-label={`Hapus ${tpl.label}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                        <div className="plus-menu-divider" />
                      </>
                    )}

                    <div className="template-section-label">Siap Pakai</div>
                    {BUILTIN_PROMPT_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        className="template-item-btn"
                        onClick={() => {
                          setInput(tpl.prompt);
                          setTemplatesOpen(false);
                          textareaRef.current?.focus();
                        }}
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mode-switch" role="group" aria-label="Chat mode">
              <button
                type="button"
                className={`mode-tab ${mode === 'chat' ? 'active' : ''}`}
                onClick={() => setMode('chat')}
              >
                Chat
              </button>
              <button
                type="button"
                className={`mode-tab ${mode === 'code' ? 'active' : ''}`}
                onClick={() => setMode('code')}
              >
                Code
              </button>
            </div>
          </div>

          <div className="composer-toolbar-right">
            {model && (
              <span className="composer-model-hint">
                {isMember ? MEMBER_MODEL_NAME : formatModelDisplayName(model)}
              </span>
            )}
            <button
              type="button"
              className={`composer-mic-btn ${isListening ? 'listening' : ''}`}
              onClick={handleToggleVoice}
              disabled={isLoading}
              title={isListening ? 'Hentikan dikte suara' : 'Dikte pesan lewat mikrofon'}
              aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
            >
              {isListening ? <MicOff size={15} /> : <Mic size={15} />}
            </button>
            {isLoading ? (
              <button
                type="button"
                className="composer-send-btn stop"
                onClick={handleStop}
                title="Hentikan"
                aria-label="Stop generating"
              >
                <Square size={13} fill="currentColor" />
              </button>
            ) : (
              <button
                type="submit"
                className="composer-send-btn"
                disabled={!canSend}
                aria-label="Kirim pesan"
              >
                <ArrowUp size={17} />
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="composer-disclaimer">
        AI dapat membuat kesalahan. Harap periksa kembali informasi penting.
      </div>
    </form>
  );

  const uploadModal = (
    <UploadModal
      key={uploadModalOpen ? 'upload-open' : 'upload-closed'}
      isOpen={uploadModalOpen}
      userId={authInfo?.userId || 'default'}
      onClose={() => setUploadModalOpen(false)}
      onTriggerDeviceUpload={() => {
        fileInputRef.current?.click();
      }}
      onSelectRecentFile={handleSelectRecentFile}
      onDropFiles={async (files) => {
        await processFiles(files);
        setUploadModalOpen(false);
      }}
    />
  );

  if (messages.length === 0) {
    return (
      <div className="welcome-stage">
        <div className="welcome-header">
          <AnthropicLogo size={36} />
          <h1 className="welcome-title">Halo, ada yang bisa dibantu?</h1>
        </div>

        {composer}
        {uploadModal}

        <div className="suggestion-row">
          {SUGGESTION_CHIPS.map((chip) => {
            const Icon = chip.icon;
            return (
              <button
                key={chip.label}
                type="button"
                className="suggestion-chip"
                onClick={() => handleChipClick(chip.prompt)}
              >
                <Icon size={14} />
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const lastAssistantModel = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant' && m.model)?.model;
  const hasSwitchedModel = Boolean(
    !isMember && lastAssistantModel && model && lastAssistantModel !== model
  );

  const attachedImagesUpTo = (msgIndex) =>
    messages
      .slice(0, msgIndex)
      .filter((m) => m.role === 'user' && Array.isArray(m.attachments))
      .flatMap((m) => m.attachments)
      .filter((att) => att.kind === 'image' && att.dataUrl);

  return (
    <div className="chat-stage">
      <div className="chat-scroll">
        <div className="chat-thread">
          {messages.map((msg, index) =>
            msg.role === 'user' ? (
              <div key={index} className="msg-row user">
                <div className="msg-user-wrap">
                  {editingIdx === index ? (
                    <div className="msg-edit-box">
                      <textarea
                        className="msg-edit-textarea"
                        rows={3}
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                      />
                      <div className="msg-edit-actions">
                        <button
                          type="button"
                          className="msg-action-btn"
                          onClick={() => setEditingIdx(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="msg-action-btn primary"
                          onClick={() => handleSaveEdit(index)}
                        >
                          Save & Send
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="msg-bubble-user">
                        {msg.attachments?.length > 0 && (
                          <div className="msg-attachments">
                            {msg.attachments.map((att) =>
                              att.kind === 'image' ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  key={att.id}
                                  src={att.dataUrl}
                                  alt={att.name}
                                  className="msg-attachment-img"
                                />
                              ) : (
                                <div key={att.id} className="msg-attachment-file">
                                  <FileText size={13} />
                                  <span>{att.name}</span>
                                </div>
                              )
                            )}
                          </div>
                        )}
                        {msg.content && <div>{msg.content}</div>}
                      </div>
                      {!isLoading && (
                        <div className="msg-actions user">
                          <button
                            type="button"
                            className="msg-action-btn"
                            onClick={() => handleStartEdit(index, msg.content)}
                            title="Edit message"
                            aria-label="Edit message"
                          >
                            <Pencil size={12} />
                            <span>Edit</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div key={index} className="msg-row assistant">
                <div
                  className={`msg-assistant-avatar ${
                    isLoading && index === messages.length - 1 && !msg.content
                      ? 'thinking'
                      : ''
                  }`}
                >
                  <AnthropicLogo size={22} />
                </div>
                <div className="msg-assistant-content">
                  {msg.model && (
                    <div className="msg-assistant-model">
                      {isMember ? MEMBER_MODEL_NAME : formatModelDisplayName(msg.model)}
                    </div>
                  )}
                  <div className="msg-assistant-body">
                    {msg.content ? (
                      <MarkdownRenderer
                        content={msg.content}
                        isStreaming={isLoading && index === messages.length - 1}
                        attachedImages={attachedImagesUpTo(index)}
                        msgIndex={index}
                        onOpenWorkspace={onOpenWorkspace}
                        activeArtifactId={activeArtifactId}
                      />
                    ) : isLoading && index === messages.length - 1 ? (
                      <div className="thinking-indicator" role="status" aria-live="polite">
                        <span>Thinking</span>
                        <span className="thinking-dots-anim" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                      </div>
                    ) : null}
                  </div>
                  {msg.content && !(isLoading && index === messages.length - 1) && (
                    <div className="msg-actions">
                      <button
                        type="button"
                        className="msg-action-btn"
                        onClick={() => handleCopyMessage(index, msg.content)}
                        title="Salin jawaban"
                      >
                        {copiedIdx === index ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copiedIdx === index ? 'Tersalin' : 'Salin'}</span>
                      </button>
                      <button
                        type="button"
                        className="msg-action-btn"
                        onClick={() => handleRegenerate(index)}
                        disabled={isLoading}
                        title="Buat ulang jawaban"
                      >
                        <RotateCcw size={12} />
                        <span>Ulangi</span>
                      </button>
                      {availableModels.length > 1 && (
                        <div
                          className="msg-retry-model-wrap"
                          ref={retryModelIdx === index ? retryMenuRef : null}
                        >
                          <button
                            type="button"
                            className={`msg-action-btn ${retryModelIdx === index ? 'primary' : ''}`}
                            onClick={() =>
                              setRetryModelIdx((prev) => (prev === index ? null : index))
                            }
                            disabled={isLoading}
                            title="Coba ulang dengan model AI lain"
                          >
                            <Shuffle size={12} />
                            <span>Model Lain</span>
                          </button>
                          {retryModelIdx === index && (
                            <div className="msg-retry-popover" role="menu">
                              <div className="template-popover-header">Coba pakai model lain:</div>
                              <div className="msg-retry-list">
                                {availableModels
                                  .filter((m) => m.model !== (msg.model || model))
                                  .slice(0, 14)
                                  .map((m) => (
                                    <button
                                      key={`${m.provider}:${m.model}`}
                                      type="button"
                                      className="msg-retry-option"
                                      onClick={() =>
                                        handleRegenerate(index, {
                                          provider: m.provider,
                                          model: m.model,
                                        })
                                      }
                                    >
                                      {formatModelDisplayName(m.model)}
                                    </button>
                                  ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        className={`msg-action-btn ${speakingIdx === index ? 'primary' : ''}`}
                        onClick={() => handleSpeakReply(index, msg.content)}
                        title={speakingIdx === index ? 'Hentikan suara' : 'Bacakan jawaban'}
                      >
                        {speakingIdx === index ? <VolumeX size={12} /> : <Volume2 size={12} />}
                        <span>{speakingIdx === index ? 'Stop' : 'Dengar'}</span>
                      </button>
                      <button
                        type="button"
                        className="msg-action-btn"
                        onClick={() => handleExportReply(index, msg.content, 'pdf')}
                        disabled={Boolean(exportingKey)}
                        title="Simpan jawaban ini sebagai PDF"
                      >
                        <Download size={12} />
                        <span>{exportingKey === `${index}:pdf` ? '...' : 'PDF'}</span>
                      </button>
                      <button
                        type="button"
                        className="msg-action-btn"
                        onClick={() => handleExportReply(index, msg.content, 'docx')}
                        disabled={Boolean(exportingKey)}
                        title="Simpan jawaban ini sebagai Word (.docx)"
                      >
                        <FileText size={12} />
                        <span>{exportingKey === `${index}:docx` ? '...' : 'Word'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="chat-composer-dock">
        <div className="chat-dock-inner">
          {hasSwitchedModel && (
            <div className="model-switch-banner">
              <span>
                Switched to <strong>{formatModelDisplayName(model)}</strong>
              </span>
              <button
                type="button"
                className="model-switch-clear-btn"
                onClick={onNewChat}
                disabled={isLoading}
              >
                New chat
              </button>
            </div>
          )}
          {composer}
        </div>
      </div>
      {uploadModal}
    </div>
  );
}
