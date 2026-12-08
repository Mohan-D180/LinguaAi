import { useEffect, useRef, useState } from 'react'
import { Activity, BookOpen, Brain, ChevronDown, CircleHelp, Clock3, Eye, EyeOff, Globe2, LogOut, Mic, MessageCircle, Plus, Send, Settings, Sparkles, Target, Trash2, TrendingUp, Volume2, X } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, type ChatSession, type Message, type ProgressOverview, type SpeechVoice, type User } from './api'
import { getSpeechLanguage, supportsSpeechOutput } from './voice'

const languages = [{name:'English',code:'en-US',flag:'🇬🇧'},{name:'Spanish',code:'es-ES',flag:'🇪🇸'},{name:'French',code:'fr-FR',flag:'🇫🇷'},{name:'German',code:'de-DE',flag:'🇩🇪'},{name:'Japanese',code:'ja-JP',flag:'🇯🇵'},{name:'Bangla',code:'bn-BD',flag:'🇧🇩'}]
const starterPrompts = ['Introduce yourself','Talk about your daily routine','Order food at a restaurant']
const MAX_MESSAGE_LENGTH = 500
const voicePreviewMessages:Record<string,string> = {English:'Hello! Let’s practice together.',Spanish:'¡Hola! Practiquemos juntos.',French:'Bonjour ! Pratiquons ensemble.',German:'Guten Tag! Lass uns gemeinsam üben.',Japanese:'こんにちは。一緒に練習しましょう。',Bangla:'আসুন, একসঙ্গে অনুশীলন করি।'}
type Session = ChatSession
function supportedLanguage(value:string){
  if(value.trim().toLowerCase()==='bengali')return 'Bangla'
  return languages.find(item=>item.name.toLowerCase()===value.trim().toLowerCase())?.name||'English'
}
export default function App() {
  const [user,setUser] = useState<User|null>(null)
  const [authMode,setAuthMode] = useState<'login'|'register'>('login')
  const [auth,setAuth] = useState({name:'',email:'',password:'',nativeLanguage:'Bengali',targetLanguage:'English',level:'A2'})
  const [showPassword,setShowPassword] = useState(false)
  const [authError,setAuthError] = useState('')
  const [loading,setLoading] = useState(true)
  const [page,setPage] = useState<'dashboard'|'practice'|'progress'|'vocabulary'|'settings'>('dashboard')
  const [sessions,setSessions] = useState<Session[]>([])
  const [voiceModels,setVoiceModels] = useState<SpeechVoice[]>([])
  const [selectedVoiceId,setSelectedVoiceId] = useState('')
  const [overview,setOverview] = useState<ProgressOverview|null>(null)
  const [level,setLevel] = useState('A2')
  const [activeSession,setActiveSession] = useState<string|null>(null)
  const [messages,setMessages] = useState<Message[]>([])
  const [draft,setDraft] = useState('')
  const [busy,setBusy] = useState(false)
  const [voiceError,setVoiceError] = useState('')
  const [recording,setRecording] = useState(false)
  const [recognizing,setRecognizing] = useState(false)
  const [toast,setToast] = useState('')
  const [topic,setTopic] = useState('Free conversation')
  const [language,setLanguage] = useState('English')
  const mediaRecorder = useRef<MediaRecorder|null>(null)
  const mediaStream = useRef<MediaStream|null>(null)
  const recordedChunks = useRef<Blob[]>([])
  const nativeLanguage = user?.nativeLanguage || 'English'
  const isBengali = ['bengali','bangla','বাংলা'].includes(nativeLanguage.trim().toLowerCase())
  useEffect(()=>{ api.me().then(r=>{setUser(r.user);setLanguage(supportedLanguage(r.user.targetLanguage))}).catch(()=>{}).finally(()=>setLoading(false)) },[])
  useEffect(()=>{
    if(!user)return
    setLevel(user.level)
    let active=true
    Promise.all([api.sessions(),api.overview()]).then(([sessionResult,progress])=>{
      if(active){setSessions(sessionResult.sessions);setOverview(progress)}
    }).catch(error=>{if(active)setToast(error instanceof Error?error.message:'Could not load your practice history.')})
    return ()=>{active=false}
  },[user])
  useEffect(()=>{
    if(!user)return
    let active=true
    setVoiceModels([])
    setSelectedVoiceId('')
    api.speechVoices(language).then(result=>{
      if(!active)return
      setVoiceModels(result.voices)
      const savedVoice=localStorage.getItem(`linguaai.voiceModel.${language}`)||''
      setSelectedVoiceId(result.voices.some(voice=>voice.id===savedVoice)?savedVoice:result.voices[0]?.id||'')
    }).catch(error=>{
      if(active){setVoiceModels([]);setSelectedVoiceId('');setToast(error instanceof Error?error.message:'Could not load local voice models.')}
    })
    return ()=>{active=false}
  },[user?.id,language])
  useEffect(()=>()=>{
    mediaRecorder.current?.stop()
    mediaStream.current?.getTracks().forEach(track=>track.stop())
  },[])
  useEffect(()=>{ if(toast){const t=setTimeout(()=>setToast(''),3000);return ()=>clearTimeout(t)} },[toast])
  async function speakTutor(text:string,automatic=false) {
    const speechLanguage=getSpeechLanguage(text,language)
    if(!supportsSpeechOutput(speechLanguage)){
      if(!automatic)setToast('Local voice output is not configured for this language yet. Text chat and available microphone input still work.')
      return
    }
    let audioUrl=''
    try{
      const voices=speechLanguage===language&&voiceModels.length?voiceModels:(await api.speechVoices(speechLanguage)).voices
      const savedVoice=localStorage.getItem(`linguaai.voiceModel.${speechLanguage}`)||''
      const voice=voices.find(item=>item.id===savedVoice)||voices[0]
      if(!voice)throw new Error(`No local voice model is available for ${speechLanguage}.`)
      const audio=await api.synthesizeSpeech(text,speechLanguage,voice.id)
      audioUrl=URL.createObjectURL(audio)
      const player=new Audio(audioUrl)
      player.addEventListener('ended',()=>URL.revokeObjectURL(audioUrl),{once:true})
      player.addEventListener('error',()=>{URL.revokeObjectURL(audioUrl);setToast('Could not play the selected local voice.')},{once:true})
      await player.play()
    }catch(error){
      if(audioUrl)URL.revokeObjectURL(audioUrl)
      setToast(error instanceof Error?error.message:'Could not play the selected local voice.')
    }
  }
  async function handleAuth(e:React.FormEvent) {
    e.preventDefault(); setAuthError(''); setLoading(true)
    try {
      const result = authMode==='login' ? await api.login(auth.email,auth.password) : await api.register({...auth})
      setUser(result.user); setLanguage(supportedLanguage(result.user.targetLanguage)); setToast('Welcome to LinguaAI!')
    } catch(e:any) { setAuthError(e.message) } finally { setLoading(false) }
  }
  async function logout(){ await api.logout().catch(()=>{}); setUser(null); setPage('dashboard'); setActiveSession(null); setMessages([]) }
  async function refreshOverview(){
    try{setOverview(await api.overview())}
    catch(error){setToast(error instanceof Error?error.message:'Could not refresh your practice summary.')}
  }
  async function savePreferences(){
    try{
      const result=await api.updateProfile({targetLanguage:language,level})
      setUser(result.user)
      setLanguage(supportedLanguage(result.user.targetLanguage))
      setToast('Learning preferences saved.')
    }catch(error){setToast(error instanceof Error?error.message:'Could not save your learning preferences.')}
  }
  async function deleteSession(id:string){
    const session=sessions.find(item=>item.id===id)
    if(!session||!window.confirm(`Delete "${session.topic||'Practice conversation'}" and its messages? This cannot be undone.`))return
    try{
      await api.deleteSession(id)
      setSessions(items=>items.filter(item=>item.id!==id))
      if(activeSession===id){setActiveSession(null);setMessages([])}
      setToast('Conversation deleted.')
      await refreshOverview()
    }catch(error){setToast(error instanceof Error?error.message:'Could not delete this conversation.')}
  }
  async function newSession() {
    try { const r=await api.createSession(language,topic); setActiveSession(r.session.id); setMessages([]); setSessions(s=>[r.session,...s]); setPage('practice'); void refreshOverview() }
    catch(e:any){setToast(e.message)}
  }
  async function openSession(id:string) {
    try { const r=await api.messages(id); setActiveSession(id); setMessages(r.messages); setLanguage(supportedLanguage(r.session.language)); setPage('practice') } catch(e:any){setToast(e.message)}
  }
  async function sendMessage(text=draft,inputType:'text'|'voice'='text') {
    if(!text.trim()||busy)return
    let sessionId=activeSession
    if(!sessionId){try{const r=await api.createSession(language,topic);sessionId=r.session.id;setActiveSession(sessionId);setSessions(s=>[r.session,...s])}catch(e:any){setToast(e.message);return}}
    if(!sessionId){setToast('Could not create a conversation. Please try again.');return}
    const temp:Message={id:`temp-${Date.now()}`,role:'user',content:text,inputType,createdAt:new Date().toISOString()}
    setMessages(m=>[...m,temp]);setDraft('');setBusy(true)
    try { const r=await api.send(sessionId,text,inputType); setMessages(m=>[...m.filter(x=>x.id!==temp.id),...(inputType==='voice'?[]:[r.message]),r.reply]); void speakTutor(r.reply.content,true); void refreshOverview() }
    catch(e:any){setMessages(m=>m.filter(x=>x.id!==temp.id));if(inputType==='text')setDraft(text);else setVoiceError('Voice message was not sent. Please record again.');setToast(e.message)}
    finally{setBusy(false)}
  }
  async function toggleVoice(){
    setVoiceError('')
    if(recording){mediaRecorder.current?.stop();return}
    if(recognizing||busy)return
    if(!window.isSecureContext){
      setVoiceError('Microphone access requires HTTPS on a network address. Open this app with https://<your-network-ip>.')
      return
    }
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
      setVoiceError('This browser cannot access the microphone. Use HTTPS and a modern browser with microphone support.')
      return
    }
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
      const mimeType=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(type=>MediaRecorder.isTypeSupported(type))||''
      const recorder=new MediaRecorder(stream,mimeType?{mimeType}:undefined)
      recordedChunks.current=[]
      mediaStream.current=stream
      mediaRecorder.current=recorder
      recorder.ondataavailable=event=>{if(event.data.size)recordedChunks.current.push(event.data)}
      recorder.onerror=()=>{setVoiceError('The microphone could not record audio. Please try again.');setRecording(false)}
      recorder.onstop=()=>{
        const blob=new Blob(recordedChunks.current,{type:recorder.mimeType||'audio/webm'})
        stream.getTracks().forEach(track=>track.stop())
        mediaStream.current=null
        mediaRecorder.current=null
        setRecording(false)
        if(blob.size===0){setVoiceError('No audio was captured. Please try again.');return}
        setRecognizing(true)
        void api.recognizeSpeech(blob,language).then(result=>{
          const text=result.text.trim()
          if(!text){setVoiceError('No speech was recognized. Please try again.');return}
          void sendMessage(text,'voice')
        }).catch(error=>setVoiceError(error instanceof Error?error.message:'Could not recognize the recording.')).finally(()=>setRecognizing(false))
      }
      recorder.start()
      setRecording(true)
    }catch(error){
      const message=error instanceof DOMException&&error.name==='NotAllowedError'
        ?'Microphone permission was denied. Allow microphone access for this site and try again.'
        :error instanceof DOMException&&error.name==='NotFoundError'
          ?'No microphone was found. Connect a microphone and try again.'
          :'Could not access the microphone. Check your browser and system permissions.'
      setVoiceError(message)
    }
  }
  function selectVoice(voiceId:string){
    setSelectedVoiceId(voiceId)
    localStorage.setItem(`linguaai.voiceModel.${language}`,voiceId)
  }
  const activityChart=overview?.dailyActivity??[]
  const activeDays=activityChart.filter(day=>day.messages>0).length
  const weeklyMessages=activityChart.reduce((total,day)=>total+day.messages,0)
  const practiceTime=overview?`${Math.floor(overview.practiceMinutes/60)}h ${overview.practiceMinutes%60}m`:'0m'
  const stats = [{label:'Estimated practice time',value:practiceTime,change:'Estimated from saved messages',icon:Clock3},{label:'Practice sessions',value:String(overview?.sessions??0),change:'Saved conversations',icon:MessageCircle},{label:'Your messages',value:String(overview?.totalMessages??0),change:'Messages sent in practice',icon:BookOpen},{label:'Active days',value:`${activeDays} / 7`,change:'Days with messages this week',icon:Target}]
  if(loading && !user) return <div className="loading-screen"><div className="brand-mark">L</div><p>Preparing your learning space...</p></div>
  if(!user) return <div className="auth-shell"><div className="auth-visual"><div className="brand"><div className="brand-mark">L</div><span>Lingua<span className="brand-accent">AI</span></span></div><div className="auth-copy"><span className="eyebrow">YOUR PERSONAL AI LANGUAGE TUTOR</span><h1>Find your voice.<br/><em>Unlock the world.</em></h1><p>Build real-world confidence through natural conversations, helpful feedback, and a learning plan that grows with you.</p><div className="floating-quote"><Sparkles size={18}/><span>“Small conversations lead to big breakthroughs.”</span></div></div><div className="auth-orb orb-one"/><div className="auth-orb orb-two"/></div><div className="auth-form-wrap"><form className="auth-card" onSubmit={handleAuth}><div className="mobile-brand"><div className="brand-mark">L</div><b>LinguaAI</b></div><span className="eyebrow">LET'S GET STARTED</span><h2>{authMode==='login'?'Welcome back':'Create your account'}</h2><p className="muted">{authMode==='login'?'Continue your language-learning journey.':'Your next conversation starts here.'}</p>{authMode==='register'&&<label>Full name<input required value={auth.name} onChange={e=>setAuth({...auth,name:e.target.value})} placeholder="Your name"/></label>}<label>Email address<input type="email" required value={auth.email} onChange={e=>setAuth({...auth,email:e.target.value})} placeholder="you@example.com"/></label><label>Password<div className="password-field"><input type={showPassword?'text':'password'} minLength={8} required value={auth.password} onChange={e=>setAuth({...auth,password:e.target.value})} placeholder="At least 8 characters"/><button type="button" className="password-toggle" aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} onClick={()=>setShowPassword(value=>!value)}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}<span>{showPassword?'Hide':'Show'}</span></button></div></label>{authMode==='register'&&<div className="form-grid"><label>Native language<select value={auth.nativeLanguage} onChange={e=>setAuth({...auth,nativeLanguage:e.target.value})}><option>Bengali</option><option>English</option><option>Spanish</option><option>French</option></select></label><label>Target language<select value={auth.targetLanguage} onChange={e=>setAuth({...auth,targetLanguage:e.target.value})}>{languages.map(item=><option key={item.name} value={item.name}>{item.name}</option>)}</select></label><label>Learning level<select value={auth.level} onChange={e=>setAuth({...auth,level:e.target.value})}><option>A1</option><option>A2</option><option>B1</option><option>B2</option><option>C1</option></select></label></div>}{authError&&<div className="error-box" role="alert">{authError}</div>}<button className="primary-btn full" disabled={loading}>{loading?'Please wait...':authMode==='login'?'Sign in':'Create account'} <span>→</span></button><p className="switch-auth">{authMode==='login'?"New to LinguaAI?":"Already have an account?"} <button type="button" onClick={()=>{setAuthMode(authMode==='login'?'register':'login');setShowPassword(false);setAuthError('')}}>{authMode==='login'?'Create an account':'Sign in'}</button></p><p className="auth-foot">By continuing, you agree to our Terms and Privacy Policy.</p></form></div></div>
    return <div className="app-shell">
    {(recording||recognizing)&&<div role="status" aria-live="polite" style={{position:'fixed',top:16,left:'50%',transform:'translateX(-50%)',zIndex:20,padding:'10px 16px',borderRadius:999,background:'#20243a',color:'#fff',fontSize:13,boxShadow:'0 8px 24px #20243a33'}}>{recording?'Listening… tap the microphone again to stop':'Recognizing your speech…'}</div>}
    <aside className="sidebar"><div className="brand"><div className="brand-mark">L</div><span>Lingua<span className="brand-accent">AI</span></span></div><div className="workspace-label">WORKSPACE</div><nav>{[{id:'dashboard',label:'Overview',icon:Activity},{id:'practice',label:'Practice room',icon:MessageCircle},{id:'progress',label:'My progress',icon:TrendingUp},{id:'vocabulary',label:'Vocabulary',icon:BookOpen}].map(item=><button key={item.id} className={`nav-item ${page===item.id?'active':''}`} onClick={()=>setPage(item.id as any)}><item.icon size={18}/>{item.label}{item.id==='practice'&&<span className="nav-dot"/>}</button>)}</nav><div className="sidebar-bottom"><button className={`nav-item ${page==='settings'?'active':''}`} onClick={()=>setPage('settings')}><Settings size={18}/>Settings</button><div className="sidebar-tip"><div className="tip-icon"><Sparkles size={16}/></div><b>A little every day</b><p>10 minutes of practice can make a difference.</p><div className="tip-progress"><span style={{width:`${Math.round(activeDays/7*100)}%`}}/></div><small>{activeDays} of 7 active days this week</small></div><div className="user-mini"><div className="avatar">{user.name.slice(0,1).toUpperCase()}</div><div className="user-mini-text"><b>{user.name}</b><small>{user.level} learner</small></div><button className="icon-btn" title="Log out" onClick={logout}><LogOut size={16}/></button></div></div></aside>
    <main className="main-area"><header className="topbar"><div><span className="breadcrumb">Workspace</span><span className="crumb-divider">/</span><b>{page==='dashboard'?'Overview':page==='practice'?'Practice room':page==='progress'?'My progress':page==='vocabulary'?'Vocabulary':'Settings'}</b></div><div className="top-actions"><div className="language-pill"><Globe2 size={15}/><select aria-label="Practice language for new sessions" value={language} onChange={e=>setLanguage(e.target.value)}>{languages.map(l=><option key={l.name}>{l.name}</option>)}</select><ChevronDown size={13}/></div><div className="avatar small">{user.name.slice(0,1).toUpperCase()}</div></div></header>
    {page==='dashboard'&&<div className="page-content">
      <section className="welcome-row"><div><span className="eyebrow">{new Date().toLocaleDateString(undefined,{weekday:'long'}).toUpperCase()}, YOUR LEARNING JOURNEY CONTINUES</span><h1>Good to see you, {user.name.split(' ')[0]} <span>✦</span></h1><p className="muted">Every word you practice brings you closer to fluency.</p></div><button className="primary-btn" onClick={newSession}><Plus size={17}/> Start practicing</button></section>
      <section className="hero-card"><div className="hero-content"><span className="hero-tag"><Sparkles size={13}/> YOUR DAILY MOMENT</span><h2>Ready to find<br/>your <em>flow?</em></h2><p>Pick a topic, start speaking, and let your AI tutor guide the conversation.</p><button className="hero-btn" onClick={newSession}>Start a conversation <span>↗</span></button></div><div className="hero-art"><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="hero-globe">あ</div><div className="bubble bubble-a">Hello!</div><div className="bubble bubble-b">¡Hola!</div><div className="bubble bubble-c">Bonjour</div><div className="spark spark-a">✦</div><div className="spark spark-b">✧</div></div></section>
      <section className="stats-grid">{stats.map(s=><div className="stat-card" key={s.label}><div className="stat-top"><span>{s.label}</span><div className="stat-icon"><s.icon size={17}/></div></div><strong>{s.value}</strong><small>{s.change}</small></div>)}</section>
      <section className="dashboard-grid"><div className="panel progress-panel"><div className="panel-heading"><div><h3>Your activity</h3><p>Messages sent each day</p></div><span className="select-lite">Last 7 days</span></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={activityChart} margin={{top:10,right:8,left:-22,bottom:0}}><defs><linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8b7cf6" stopOpacity={.28}/><stop offset="100%" stopColor="#8b7cf6" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#edf0f5"/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{fill:'#9299aa',fontSize:11}}/><YAxis axisLine={false} tickLine={false} tick={{fill:'#9299aa',fontSize:11}} allowDecimals={false}/><Tooltip/><Area type="monotone" dataKey="messages" stroke="#8272ed" strokeWidth={2.5} fill="url(#activityFill)"/></AreaChart></ResponsiveContainer></div><div className="chart-foot"><span><i className="legend-dot"/> Your messages</span><b>{weeklyMessages} <small>this week</small></b></div></div>
      <div className="panel insight-panel"><div className="panel-heading"><div><h3><Sparkles size={17} className="purple-icon"/> About your progress</h3><p>A clear view of your practice activity</p></div></div><div className="insight-body"><div className="insight-icon"><Brain size={21}/></div><div><b>Summaries use your saved activity</b><p>Message counts and estimated practice time describe usage; they are not validated measures of language proficiency.</p></div></div><button className="text-btn" onClick={()=>setPage('progress')}>Explore your progress <span>→</span></button></div></section>
      <section className="panel recent-panel"><div className="panel-heading"><div><h3>Recent practice</h3><p>Pick up where you left off</p></div><button className="text-btn" onClick={()=>setPage('practice')}>View all <span>→</span></button></div>{sessions.length?sessions.slice(0,3).map(s=><button className="recent-row" key={s.id} onClick={()=>openSession(s.id)}><div className="recent-icon"><MessageCircle size={17}/></div><div className="recent-info"><b>{s.topic||'Practice conversation'}</b><small>{s.language||language} · {new Date(s.createdAt).toLocaleDateString()}</small></div><span className="recent-open">Continue →</span></button>):<div className="empty-inline">Your conversations will appear here after your first practice session.</div>}</section>
    </div>}
    {page==='practice'&&<div className="page-content practice-page">
      <div className="practice-heading"><div><span className="eyebrow">SPEAK WITH CONFIDENCE</span><h1>Your practice room</h1><p className="muted">A safe space to make mistakes, learn, and grow.</p></div><button className="secondary-btn" onClick={newSession}><Plus size={16}/> New session</button></div>
      <div className="practice-layout"><div className="chat-panel panel">
        <div className="chat-top"><div className="tutor-avatar"><Sparkles size={20}/></div><div><b>Your AI language tutor</b><small><span className="online-dot"/> Ready to practice · {language}</small></div><button className="icon-btn" title="New session" onClick={newSession}><Plus size={18}/></button></div>
        <div className="chat-messages">{messages.filter(m=>!(m.role==='user'&&m.inputType==='voice')).length===0?<div className="chat-welcome"><div className="welcome-orb"><MessageCircle size={28}/></div><h2>Let's get talking.</h2><p>Choose a conversation starter or send your first message. I'll help you learn as we go.</p><div className="starter-list">{starterPrompts.map(p=><button key={p} onClick={()=>sendMessage(p)}>{p}<span>↗</span></button>)}</div></div>:messages.filter(m=>!(m.role==='user'&&m.inputType==='voice')).map(m=><div className={`message-row ${m.role}`} key={m.id}><div className="message-avatar">{m.role==='assistant'?<Sparkles size={14}/>:user.name.slice(0,1).toUpperCase()}</div><div className="message-content"><div className="message-meta">{m.role==='assistant'?'LinguaAI':'You'} <small>{new Date(m.createdAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></div><div className="message-bubble">{m.content}</div>{m.role==='assistant'&&<button className="speak-link" onClick={()=>void speakTutor(m.content)}><Volume2 size={14}/> Listen</button>}</div></div>)}{busy&&<div className="typing" role="status" aria-live="polite"><span/><span/><span/> LinguaAI is thinking...</div>}</div>
        <div className="chat-composer"><div className="composer-box"><textarea aria-label="Message to your language tutor" maxLength={MAX_MESSAGE_LENGTH} value={draft} onChange={e=>setDraft(e.target.value.slice(0,MAX_MESSAGE_LENGTH))} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendMessage()}}} placeholder={isBengali?`Type in English or Banglish/Bengali...`:`Type in ${nativeLanguage} or English...`} rows={2}/><small className="character-count" aria-live="polite">{draft.length}/{MAX_MESSAGE_LENGTH} characters</small><div className="composer-actions"><span>↵ Enter to send</span><div><button className="mic-btn" aria-label="Record a voice message" title="Record with local Whisper" disabled={busy} onClick={toggleVoice}><Mic size={17}/></button><button className="send-btn" aria-label="Send message" disabled={!draft.trim()||busy} onClick={()=>sendMessage()}><Send size={16}/></button></div></div></div>{voiceError&&<p className="voice-error" role="alert">{voiceError}</p>}<small className="composer-note">Voice recordings are transcribed locally; the transcript is kept out of the visible chat.</small></div>
      </div><aside className="practice-aside"><div className="panel session-settings"><h3><Target size={17}/> Session setup</h3><label>Practice language<select value={language} onChange={e=>setLanguage(e.target.value)}>{languages.map(l=><option key={l.name}>{l.name}</option>)}</select></label><label>Conversation topic<select value={topic} onChange={e=>setTopic(e.target.value)}><option>Free conversation</option><option>Travel and culture</option><option>Work and career</option><option>Food and restaurants</option><option>Daily life</option><option>Technology</option></select></label><div className="level-note"><div><b>Your level</b><span>{user.level}</span></div><p>Your tutor adapts vocabulary and sentence complexity to your current level.</p></div></div><div className="panel practice-tip"><div className="tip-icon"><LightbulbIcon/></div><h3>Practice tip</h3><p>Try to answer in 2–3 complete sentences. The more you express, the more useful your feedback becomes.</p></div></aside></div>
    </div>}
    {page==='progress'&&<div className="page-content"><div className="practice-heading"><div><span className="eyebrow">YOUR PRACTICE, AT A GLANCE</span><h1>My progress</h1><p className="muted">A summary of activity saved in your conversations.</p></div></div><div className="stats-grid">{stats.map(s=><div className="stat-card" key={s.label}><div className="stat-top"><span>{s.label}</span><div className="stat-icon"><s.icon size={17}/></div></div><strong>{s.value}</strong><small>{s.change}</small></div>)}</div><div className="panel progress-panel wide-panel"><div className="panel-heading"><div><h3>Messages sent per day</h3><p>Conversation messages in the last seven days</p></div></div><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><AreaChart data={activityChart}><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#edf0f5"/><XAxis dataKey="day" axisLine={false} tickLine={false}/><YAxis axisLine={false} tickLine={false} allowDecimals={false}/><Tooltip/><Area type="monotone" dataKey="messages" stroke="#8272ed" fill="#8272ed" fillOpacity={.12}/></AreaChart></ResponsiveContainer></div></div><div className="panel"><div className="panel-heading"><div><h3>Understanding this summary</h3><p>Usage data, not a proficiency assessment</p></div></div><div className="guidance-row"><div className="guidance-icon"><BookOpen/></div><div><b>{overview?.totalMessages??0} user messages saved</b><p>Messages and estimated practice time are calculated from your saved chat history. They do not measure language proficiency.</p></div></div></div></div>}
    {page==='vocabulary'&&<div className="page-content"><div className="practice-heading"><div><span className="eyebrow">WORDS THAT TAKE YOU FURTHER</span><h1>Your vocabulary</h1><p className="muted">A personal collection of useful words from your learning journey.</p></div></div><div className="empty-vocab"><div className="welcome-orb"><BookOpen size={28}/></div><h2>Your word collection starts here</h2><p>As you practice, save useful vocabulary and review it here. Vocabulary saving is a planned extension in this starter build.</p><button className="primary-btn" onClick={()=>setPage('practice')}>Practice a conversation</button></div></div>}
    {page==='settings'&&<div className="page-content"><div className="practice-heading"><div><span className="eyebrow">MAKE LINGUAAI YOURS</span><h1>Settings</h1><p className="muted">Manage your learning preferences and saved conversations.</p></div></div><div className="panel settings-panel"><h3>Profile</h3><div className="settings-row"><span>Name</span><b>{user.name}</b></div><div className="settings-row"><span>Email</span><b>{user.email}</b></div><div className="settings-row"><span>Native language</span><b>{user.nativeLanguage}</b></div><label>Target language<select value={language} onChange={e=>setLanguage(e.target.value)}>{languages.map(item=><option key={item.name} value={item.name}>{item.name}</option>)}</select></label><label>Proficiency level<select value={level} onChange={e=>setLevel(e.target.value)}>{['A1','A2','B1','B2','C1'].map(value=><option key={value}>{value}</option>)}</select></label><button className="secondary-btn" type="button" onClick={()=>void savePreferences()}>Save learning preferences</button><label className="voice-preference">AI tutor voice for {language}<select aria-label={`AI tutor voice for ${language}`} value={selectedVoiceId} onChange={e=>selectVoice(e.target.value)} disabled={!voiceModels.length}><option value="" disabled>{!supportsSpeechOutput(language)?'Speech output unavailable':voiceModels.length?'Choose a voice':'Loading local voices...'}</option>{voiceModels.map(voice=><option key={voice.id} value={voice.id}>{voice.name}</option>)}</select><small>{supportsSpeechOutput(language)?`Local voice models include the available configured speakers for ${language}. Replies in Bangla remain text-only; Bengali microphone input still works.`:'Local speech output is not configured for this language yet. Microphone input may still be available.'}</small><button className="secondary-btn" type="button" disabled={!selectedVoiceId} onClick={()=>void speakTutor(voicePreviewMessages[language]||'Hello! Let’s practice together.')}><Volume2 size={15}/> Preview voice</button></label><button className="secondary-btn danger-btn" onClick={logout}><LogOut size={16}/> Sign out</button></div><div className="panel settings-panel"><div className="panel-heading"><div><h3>Saved conversations</h3><p>Delete practice sessions and their messages from your account.</p></div></div>{sessions.length?sessions.map(session=><div className="settings-row" key={session.id}><div><b>{session.topic||'Practice conversation'}</b><small>{session.language||language} · {new Date(session.createdAt).toLocaleDateString()}</small></div><button className="icon-btn" type="button" title="Delete conversation" aria-label={`Delete ${session.topic||'practice conversation'}`} onClick={()=>void deleteSession(session.id)}><Trash2 size={16}/></button></div>):<div className="empty-inline">You have no saved conversations yet.</div>}</div></div>}
    </main>{toast&&<div className="toast"><span>✦</span>{toast}<button onClick={()=>setToast('')}><X size={14}/></button></div>}
  </div>
}
function LightbulbIcon(){return <CircleHelp size={19}/>}
