"use client";
import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabaseClient';
import CryptoJS from 'crypto-js';
import SimplePeer from 'simple-peer';
import { 
  Paperclip, Send, Trash2, ShieldAlert, FileText, Mic, StopCircle, 
  Lock, Video, Phone, Edit2, Flame, Languages, VenetianMask,
  Reply, X, Power, Monitor, MoreVertical, Terminal, Cpu, LogOut
} from 'lucide-react';

export default function Home() {
  // --- STATE ---
  const [view, setView] = useState('BOOT'); 
  const [callState, setCallState] = useState('IDLE');
  
  // --- USER ---
  const [username, setUsername] = useState('');
  const [targetRoom, setTargetRoom] = useState('');
  const [targetPass, setTargetPass] = useState('');
  
  // --- CHAT ---
  const [roomData, setRoomData] = useState(null); 
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [partnerName, setPartnerName] = useState(null);
  
  // --- TOOLS ---
  const [editingId, setEditingId] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [activeMenuId, setActiveMenuId] = useState(null);
  const [isStealth, setIsStealth] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState(null);
  const [translatedText, setTranslatedText] = useState({});

  // --- VIDEO ---
  const [myStream, setMyStream] = useState(null);
  const [peerStream, setPeerStream] = useState(null);
  const connectionRef = useRef();
  
  // --- REFS ---
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  // --- BOOT SEQUENCE ---
  useEffect(() => {
    setTimeout(() => setView('LOBBY'), 1500);
  }, []);

  // --- ENCRYPTION ---
  const encrypt = (text) => {
    const key = roomData?.password || 'default-key'; 
    return CryptoJS.AES.encrypt(text, key).toString();
  };

  const decrypt = (cipherText) => {
    const key = roomData?.password || 'default-key';
    try {
      const bytes = CryptoJS.AES.decrypt(cipherText, key);
      const originalText = bytes.toString(CryptoJS.enc.Utf8);
      if (originalText.startsWith('{"type":') || originalText.startsWith('{"reply":')) return JSON.parse(originalText);
      return originalText || "🔒";
    } catch (e) { return "🔒"; }
  };

  // --- ANONYMOUS CHAT ---
  const findAnonymousChat = async () => {
    if (!username) return alert("IDENTITY REQUIRED");
    setView('WAITING');

    // 1. Clean previous state
    await supabase.from('queue').delete().eq('user_id', username);

    // 2. Check Queue
    const { data: waiting } = await supabase.from('queue').select('*').neq('user_id', username).limit(1);

    if (waiting && waiting.length > 0) {
      // --- I AM THE MATCHER ---
      const partner = waiting[0];
      const anonRoom = `ANON-${Date.now()}`;
      const anonPass = `KEY-${Math.random().toString(36)}`;

      // Claim the partner
      await supabase.from('queue').delete().eq('id', partner.id);

      // Signal them
      await supabase.from('signals').insert({ 
        room_id: 'global_queue', 
        user_id: partner.user_id, 
        type: 'match_found', 
        data: { room: anonRoom, pass: anonPass, partner: username } 
      });

      // Join
      setPartnerName(partner.user_id);
      joinRoom(anonRoom, anonPass);

    } else {
      // --- I AM WAITING ---
      await supabase.from('queue').insert({ user_id: username });

      const channel = supabase.channel('global_queue')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'signals', filter: `room_id=eq.global_queue` }, 
        (payload) => {
          if (payload.new.user_id === username && payload.new.type === 'match_found') {
            const { room, pass, partner } = payload.new.data;
            setPartnerName(partner);
            joinRoom(room, pass);
            supabase.removeChannel(channel);
          }
        })
        .subscribe();
    }
  };

  // --- ROOM ENTRY ---
  const handleEnterRoom = async () => {
    if (!username || !targetRoom || !targetPass) return alert("MISSING CREDENTIALS");
    
    // Decoy Check
    if (targetPass === 'decoy') { setView('DECOY'); return; }

    const { data: exists } = await supabase.from('rooms').select('*').eq('name', targetRoom).single();
    
    if (exists) {
       if (exists.password !== targetPass) return alert("ACCESS DENIED");
       joinRoom(exists.name, exists.password);
    } else {
       await supabase.from('rooms').insert([{ name: targetRoom, password: targetPass, type: 'private' }]);
       joinRoom(targetRoom, targetPass);
    }
  };

  const joinRoom = (name, pass) => {
    setRoomData({ name, password: pass });
    setView('CHAT');
    setMessages([]);
  };

  // --- CHAT LOGIC ---
  useEffect(() => {
    if (view !== 'CHAT' || !roomData) return;

    // Load History
    const loadHistory = async () => {
       const { data } = await supabase.from('messages').select('*').eq('room', roomData.name).order('created_at', { ascending: true });
       if(data) setMessages(data);
    };
    loadHistory();

    // Subscribe
    const channel = supabase.channel(`room:${roomData.name}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `room=eq.${roomData.name}` }, 
      (payload) => {
        if (payload.eventType === 'INSERT') {
            setMessages(c => [...c, payload.new]);
        }
        if (payload.eventType === 'DELETE') setMessages(c => c.filter(m => m.id !== payload.old.id));
        if (payload.eventType === 'UPDATE') setMessages(c => c.map(m => m.id === payload.new.id ? payload.new : m));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'signals', filter: `room_id=eq.${roomData.name}` }, 
      (payload) => {
        const { type, user_id, data } = payload.new;
        if (user_id === username) return;
        if (type === 'call-offer' && callState === 'IDLE') {
           if(confirm(`SECURE CALL FROM ${user_id}. ACCEPT?`)) answerCall(data);
        }
        if (type === 'call-answer' && connectionRef.current) connectionRef.current.signal(data);
      })
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [view, roomData, callState]);

  useEffect(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), [messages]);

  // --- SENDING ---
  const sendMessage = async () => {
    if (!newMessage.trim()) return;

    // CLI Commands
    if (newMessage === '/nuke') { nukeRoom(); setNewMessage(''); return; }
    if (newMessage === '/clear') { setMessages([]); setNewMessage(''); return; }

    if (editingId) {
       const enc = encrypt(newMessage + " (edited)");
       await supabase.from('messages').update({ content: enc }).eq('id', editingId);
       setEditingId(null);
    } else {
       let content = newMessage;
       if (replyingTo) content = JSON.stringify({ reply: true, replyToUser: replyingTo.username, replyText: replyingTo.text, text: newMessage });
       const enc = encrypt(content);
       await supabase.from('messages').insert([{ content: enc, username, room: roomData.name }]);
       setReplyingTo(null);
    }
    setNewMessage('');
    setActiveMenuId(null);
  };

  const handleMenuAction = async (action, msg, text) => {
    setActiveMenuId(null);
    if (action === 'REPLY') { setReplyingTo({ username: msg.username, text }); }
    if (action === 'EDIT') { setEditingId(msg.id); setNewMessage(text); }
    if (action === 'DELETE') { 
       const { error } = await supabase.from('messages').delete().eq('id', msg.id); 
       if(!error) setMessages(prev => prev.filter(m => m.id !== msg.id));
    }
  };

  const nukeRoom = async () => {
    if(confirm("⚠ NUKE PROTOCOL: DELETE ALL DATA?")) {
      await supabase.from('messages').delete().eq('room', roomData.name);
      await supabase.from('rooms').delete().eq('name', roomData.name);
      setView('LOBBY');
    }
  };

  // --- MEDIA ---
  const handleUpload = async (file, type='file') => {
    if(!file) return;
    setUploading(true);
    const name = `${Date.now()}_${file.name.replace(/\s/g,'')}`;
    const { error } = await supabase.storage.from('uploads').upload(`${roomData.name}/${name}`, file);
    if (!error) {
       const { data: { publicUrl } } = supabase.storage.from('uploads').getPublicUrl(`${roomData.name}/${name}`);
       const msg = JSON.stringify({ type, url: publicUrl, name: file.name, fileType: file.type });
       await supabase.from('messages').insert([{ content: encrypt(msg), username, room: roomData.name }]);
    }
    setUploading(false);
  };

  const startVoice = async () => {
     try {
       const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
       const recorder = new MediaRecorder(stream);
       const chunks = [];
       recorder.ondataavailable = e => chunks.push(e.data);
       recorder.onstop = () => {
           const blob = new Blob(chunks, { type: 'audio/webm' });
           handleUpload(new File([blob], "voice.webm", { type: 'audio/webm' }), 'audio');
           stream.getTracks().forEach(t=>t.stop());
       };
       recorder.start();
       setMediaRecorder(recorder);
       setRecording(true);
     } catch(e) { alert("Mic Error"); }
  };
  const stopVoice = () => { if(mediaRecorder) mediaRecorder.stop(); setRecording(false); };

  // --- VIDEO ---
  const startCall = async (video) => {
    setCallState('CONNECTING');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video, audio: true });
      setMyStream(stream);
      const peer = new SimplePeer({ initiator: true, trickle: false, stream });
      peer.on('signal', data => supabase.from('signals').insert({ room_id: roomData.name, user_id: username, type: 'call-offer', data }));
      peer.on('stream', s => { setPeerStream(s); setCallState('CONNECTED'); });
      connectionRef.current = peer;
    } catch(e) { setCallState('IDLE'); alert("Device Error"); }
  };

  const answerCall = async (signalData) => {
    setCallState('CONNECTING');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      setMyStream(stream);
      const peer = new SimplePeer({ initiator: false, trickle: false, stream });
      peer.on('signal', data => supabase.from('signals').insert({ room_id: roomData.name, user_id: username, type: 'call-answer', data }));
      peer.on('stream', s => { setPeerStream(s); setCallState('CONNECTED'); });
      peer.signal(signalData);
      connectionRef.current = peer;
    } catch(e) { setCallState('IDLE'); }
  };

  const endCall = () => {
      if(connectionRef.current) connectionRef.current.destroy();
      setCallState('IDLE'); setMyStream(null); setPeerStream(null); window.location.reload(); 
  };

  // --- VIEWS ---
  if(isStealth) return <div className="h-screen bg-white p-4 font-mono text-xs text-black" onDoubleClick={()=>setIsStealth(false)}><h1>SYSTEM_LOGS_DUMP.csv</h1><p>Double Click to Exit</p></div>;
  if(view === 'DECOY') return <div className="h-screen bg-white p-8 text-black"><h1>To-Do List</h1><ul><li>Buy Milk</li><li>Walk Dog</li></ul></div>;

  if (view === 'BOOT') return (
    <div className="h-screen bg-black text-green-500 font-mono flex items-center justify-center flex-col">
       <Cpu size={64} className="animate-spin mb-4"/>
       <p className="animate-pulse">INITIALIZING SECURE PROTOCOLS...</p>
    </div>
  );

  if (view === 'WAITING') return (
    <div className="h-screen bg-black flex flex-col items-center justify-center text-green-500 font-mono">
       <div className="w-16 h-16 border-4 border-green-500 border-t-transparent rounded-full animate-spin mb-6"></div>
       <p className="animate-pulse text-xl">SCANNING GLOBAL FREQUENCIES...</p>
       <button onClick={()=>setView('LOBBY')} className="mt-8 border border-red-500 text-red-500 px-4 py-2">ABORT</button>
    </div>
  );

  // LOBBY
  if (view === 'LOBBY') return (
    <div className="min-h-screen bg-black text-green-500 font-mono p-4 flex flex-col items-center justify-center relative overflow-hidden">
       <div className="absolute inset-0 bg-[linear-gradient(rgba(0,255,0,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(0,255,0,0.03)_1px,transparent_1px)] bg-[size:20px_20px]"></div>
       
       <div className="z-10 w-full max-w-sm bg-gray-950 border border-green-800 p-8 rounded-lg shadow-[0_0_30px_rgba(0,255,0,0.15)]">
           <h1 className="text-3xl font-bold mb-6 text-center tracking-widest flex items-center justify-center gap-2"><Terminal/> SPECTRE V12</h1>
           
           <div className="space-y-4">
              <div>
                 <label className="text-[10px] tracking-widest text-green-700">CODENAME</label>
                 <input className="w-full bg-black border border-green-900 p-3 text-green-400 focus:border-green-500 outline-none transition-all" 
                   value={username} onChange={e=>setUsername(e.target.value)} placeholder="AGENT ID"/>
              </div>

              <div className="pt-4 border-t border-green-900/50">
                 <label className="text-[10px] tracking-widest text-green-700">SECURE UPLINK</label>
                 <input className="w-full bg-black border border-green-900 p-2 mb-2 outline-none" 
                   value={targetRoom} onChange={e=>setTargetRoom(e.target.value)} placeholder="CHANNEL"/>
                 <input className="w-full bg-black border border-green-900 p-2 outline-none" type="password"
                   value={targetPass} onChange={e=>setTargetPass(e.target.value)} placeholder="KEY"/>
                 <button onClick={handleEnterRoom} className="w-full bg-green-900/40 hover:bg-green-800 text-green-400 border border-green-700 p-3 mt-3 font-bold flex justify-center gap-2">
                    <Lock size={16}/> CONNECT
                 </button>
              </div>

              <div className="pt-4">
                 <button onClick={findAnonymousChat} className="w-full border border-blue-900/50 text-blue-500 p-3 hover:bg-blue-900/10 flex items-center justify-center gap-2">
                    <VenetianMask size={16}/> ANONYMOUS ROUTING
                 </button>
              </div>
           </div>
       </div>
    </div>
  );

  // CHAT
  return (
    <div className="flex flex-col h-[100dvh] bg-gray-950 text-green-500 font-mono relative">
       {/* CALL OVERLAY */}
       {callState !== 'IDLE' && (
           <div className="fixed inset-0 bg-black/95 z-50 flex flex-col items-center justify-center p-4">
               <div className="flex flex-1 w-full gap-2 relative">
                  {peerStream && <video ref={ref=>ref&&(ref.srcObject=peerStream)} autoPlay className="flex-1 bg-gray-900 border border-green-500 object-cover rounded"/>}
                  {myStream && <video ref={ref=>ref&&(ref.srcObject=myStream)} autoPlay muted className="w-32 h-48 absolute top-4 right-4 border-2 border-green-500 object-cover rounded shadow-lg"/>}
               </div>
               <button onClick={endCall} className="bg-red-600 p-4 rounded-full text-white mt-4"><Phone size={32}/></button>
           </div>
       )}

       {/* HEADER */}
       <div className="p-3 bg-black border-b border-green-900 flex justify-between items-center shadow-lg z-20">
          <div>
             <h2 className="font-bold flex items-center gap-2 text-sm text-green-400"><Lock size={12}/> {roomData.name}</h2>
             {partnerName && <span className="text-[10px] text-blue-400 block">LINKED: {partnerName}</span>}
          </div>
          <div className="flex gap-4">
             <button onClick={()=>startCall(false)}><Phone size={18}/></button>
             <button onClick={()=>startCall(true)}><Video size={18}/></button>
             <button onClick={()=>setIsStealth(true)}><ShieldAlert size={18} className="text-yellow-600"/></button>
             <button onClick={()=>setView('LOBBY')}><LogOut size={18} className="text-orange-500"/></button>
             <button onClick={nukeRoom}><Power size={18} className="text-red-600"/></button>
          </div>
       </div>

       {/* MESSAGES */}
       <div className="flex-1 overflow-y-auto p-3 space-y-4 pb-20" onClick={()=>setActiveMenuId(null)}>
          {messages.map((msg) => {
             const isMe = msg.username === username;
             const decrypted = decrypt(msg.content);
             let isObj = typeof decrypted === 'object';
             let text = isObj ? (decrypted.type==='file'?decrypted.name:'Audio Clip') : decrypted;
             let replyInfo = null;

             if(isObj && decrypted.reply) { replyInfo=decrypted; text=decrypted.text; isObj=false; }

             return (
                <div key={msg.id} className={`flex ${isMe?'justify-end':'justify-start'} relative group`} 
                     onDoubleClick={(e)=>{e.stopPropagation(); setActiveMenuId(msg.id)}}>
                   
                   {/* 3 DOTS */}
                   <button onClick={(e)=>{e.stopPropagation(); setActiveMenuId(activeMenuId===msg.id?null:msg.id)}} 
                      className={`p-1 text-green-800 hover:text-green-500 ${isMe?'-order-1 mr-1':'ml-1 order-last'}`}>
                      <MoreVertical size={14}/>
                   </button>

                   {/* BUBBLE */}
                   <div className={`max-w-[80%] border p-2 rounded relative ${isMe?'bg-green-900/20 border-green-800':'bg-gray-900 border-gray-800'}`}>
                      {replyInfo && <div className="border-l-2 border-green-500 pl-2 mb-1 text-[10px] text-gray-500 bg-black/40 p-1 truncate">{replyInfo.replyText}</div>}
                      <div className="text-[10px] text-green-700 font-bold mb-1">@{msg.username}</div>
                      
                      {isObj && decrypted.url ? (
                         decrypted.type === 'audio' ? <audio controls src={decrypted.url} className="h-8 w-40"/> :
                         decrypted.fileType?.startsWith('image') ? <img src={decrypted.url} className="max-h-48 rounded"/> :
                         <a href={decrypted.url} target="_blank" className="underline flex gap-1 items-center"><FileText size={14}/> {text}</a>
                      ) : (
                         <p className="text-sm whitespace-pre-wrap">{text}</p>
                      )}
                   </div>

                   {/* MENU DROPDOWN */}
                   {activeMenuId === msg.id && (
                      <div className={`absolute top-6 ${isMe?'right-0':'left-0'} bg-black/95 border border-green-500 p-1 rounded shadow-2xl z-50 flex flex-col gap-1 w-36 backdrop-blur-md`}>
                         <button onClick={()=>handleMenuAction('REPLY',msg,text)} className="flex gap-2 p-2 hover:bg-green-900/50 text-xs text-left"><Reply size={12}/> Reply</button>
                         {isMe && <button onClick={()=>handleMenuAction('EDIT',msg,text)} className="flex gap-2 p-2 hover:bg-green-900/50 text-xs text-left text-yellow-500"><Edit2 size={12}/> Edit</button>}
                         {isMe && <button onClick={()=>handleMenuAction('DELETE',msg,text)} className="flex gap-2 p-2 hover:bg-green-900/50 text-xs text-left text-red-500"><Trash2 size={12}/> Delete</button>}
                      </div>
                   )}
                </div>
             );
          })}
          <div ref={messagesEndRef}/>
       </div>

       {/* REPLY BAR */}
       {replyingTo && (
          <div className="bg-gray-900 border-t border-green-800 p-2 flex justify-between items-center z-10">
             <span className="text-xs text-green-400 truncate w-3/4">Replying: {replyingTo.text}</span>
             <button onClick={()=>setReplyingTo(null)}><X size={16}/></button>
          </div>
       )}

       {/* INPUT */}
       <div className="p-2 bg-black border-t border-green-900 flex gap-2 items-center pb-safe z-20">
          <input type="file" ref={fileInputRef} className="hidden" onChange={e=>handleUpload(e.target.files[0])}/>
          <button onClick={()=>fileInputRef.current.click()} disabled={uploading} className="text-green-600">{uploading?'...':<Paperclip size={20}/>}</button>
          <button onMouseDown={startVoice} onMouseUp={stopVoice} onTouchStart={startVoice} onTouchEnd={stopVoice} className={`p-2 rounded-full ${recording?'bg-red-600 text-white animate-pulse':'text-green-600'}`}>{recording?<StopCircle size={20}/>:<Mic size={20}/>}</button>
          
          <input value={newMessage} onChange={e=>setNewMessage(e.target.value)} onKeyDown={e=>e.key==='Enter'&&sendMessage()}
             className={`flex-1 bg-gray-900 p-2 rounded outline-none ${editingId?'border border-yellow-500 text-yellow-500':'border border-green-900'}`}
             placeholder={editingId?"Editing...":"/>_"}/>
          
          {editingId && <button onClick={()=>{setEditingId(null); setNewMessage('');}}><X size={20} className="text-red-500"/></button>}
          <button onClick={sendMessage} className="text-green-500"><Send size={20}/></button>
       </div>
    </div>
  );
}