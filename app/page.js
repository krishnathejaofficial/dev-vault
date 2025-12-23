"use client";
import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabaseClient'; // Adjusted path for your folder structure
import CryptoJS from 'crypto-js';

export default function Home() {
  // --- VARIABLES ---
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [username, setUsername] = useState('');
  const [room, setRoom] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const messagesEndRef = useRef(null);

  // --- ENCRYPTION LOGIC ---
  const encrypt = (text) => {
    if (!secretKey) return text;
    return CryptoJS.AES.encrypt(text, secretKey).toString();
  };

  const decrypt = (cipherText) => {
    if (!secretKey) return cipherText;
    try {
      const bytes = CryptoJS.AES.decrypt(cipherText, secretKey);
      const originalText = bytes.toString(CryptoJS.enc.Utf8);
      return originalText || "🔒 Encrypted Message (Wrong Key)";
    } catch (e) {
      return "🔒 Encrypted Message (Wrong Key)";
    }
  };

  // --- DATABASE LOGIC ---
  useEffect(() => {
    if (!isLoggedIn) return;

    // 1. Load initial messages
    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('room', room)
        .order('created_at', { ascending: true });
      
      if (data) setMessages(data);
      if (error) console.error("Error loading messages:", error);
    };

    fetchMessages();

    // 2. Listen for REALTIME updates
    const channel = supabase
      .channel(`room:${room}`)
      .on('postgres_changes', 
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `room=eq.${room}` }, 
        (payload) => {
          setMessages((current) => [...current, payload.new]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isLoggedIn, room]);

  // Scroll to bottom when new message arrives
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // --- SEND MESSAGE ---
  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    const encryptedContent = encrypt(newMessage);

    const { error } = await supabase.from('messages').insert([
      { content: encryptedContent, username: username, room: room }
    ]);

    if (error) console.error("Error sending:", error);
    else setNewMessage('');
  };

  // --- LOGIN SCREEN UI ---
  if (!isLoggedIn) {
    return (
      <div className="flex items-center justify-center h-screen bg-black text-green-500 font-mono">
        <div className="border border-green-500 p-8 rounded bg-gray-900 w-96 shadow-2xl">
          <h1 className="text-3xl mb-6 font-bold text-center tracking-widest">DEV_VAULT</h1>
          
          <label className="block text-xs mb-1 text-green-700">CODENAME</label>
          <input 
            className="w-full bg-black border border-green-700 p-2 mb-4 text-white focus:outline-none focus:border-green-400"
            placeholder="e.g. Neo" 
            onChange={(e) => setUsername(e.target.value)} 
          />
          
          <label className="block text-xs mb-1 text-green-700">FREQUENCY (ROOM)</label>
          <input 
            className="w-full bg-black border border-green-700 p-2 mb-4 text-white focus:outline-none focus:border-green-400"
            placeholder="e.g. Operation-X" 
            onChange={(e) => setRoom(e.target.value)} 
          />
          
          <label className="block text-xs mb-1 text-green-700">ENCRYPTION KEY</label>
          <input 
            className="w-full bg-black border border-green-700 p-2 mb-6 text-white focus:outline-none focus:border-green-400"
            type="password" 
            placeholder="Shared Secret Password" 
            onChange={(e) => setSecretKey(e.target.value)} 
          />
          
          <button 
            onClick={() => {
              if(username && room && secretKey) setIsLoggedIn(true);
              else alert("All fields are required for secure access.");
            }}
            className="w-full bg-green-800 hover:bg-green-600 text-black font-bold p-2 transition-colors"
          >
            INITIALIZE UPLINK
          </button>
        </div>
      </div>
    );
  }

  // --- CHAT SCREEN UI ---
  return (
    <div className="flex flex-col h-screen bg-gray-900 text-gray-200 font-mono">
      {/* Header */}
      <div className="p-4 bg-black border-b border-green-800 flex justify-between items-center shadow-lg">
        <div>
          <h2 className="text-xl text-green-500 font-bold tracking-wider">//{room.toUpperCase()}</h2>
          <span className="text-xs text-green-800">SECURE CONNECTION ESTABLISHED</span>
        </div>
        <button onClick={() => window.location.reload()} className="text-red-500 text-xs border border-red-900 px-3 py-1 hover:bg-red-900">
          TERMINATE
        </button>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-900">
        {messages.map((msg) => {
          const isMe = msg.username === username;
          return (
            <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] p-3 border ${isMe ? 'bg-green-900/20 border-green-600 text-green-100' : 'bg-gray-800/50 border-gray-600 text-gray-300'}`}>
                <div className="text-[10px] uppercase tracking-widest mb-1 opacity-50 flex justify-between gap-4">
                  <span>{msg.username}</span>
                  <span>{new Date(msg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                </div>
                <div className="break-words font-sans text-sm">{decrypt(msg.content)}</div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <form onSubmit={handleSendMessage} className="p-4 bg-black border-t border-green-800 flex gap-2">
        <input 
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          className="flex-1 bg-gray-900 text-green-400 p-3 border border-green-900 focus:outline-none focus:border-green-500 font-mono"
          placeholder="Enter encrypted data packet..." 
        />
        <button type="submit" className="bg-green-700 hover:bg-green-500 text-black font-bold px-6 py-2">
          SEND
        </button>
      </form>
    </div>
  );
}