import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, setDoc, onSnapshot, updateDoc, getDoc, setLogLevel } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// -------------------- Variables --------------------
let app = null, db = null, auth = null, userId = null, isAuthReady = false;
const STORAGE_PATH = (appId, uid) => `/artifacts/${appId}/users/${uid}/chatDataV3`;
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

let contactName = 'Contact';
let messages = [];
let chatBackground = '';

const setupScreen = document.getElementById('setup-screen');
const chatScreen = document.getElementById('chat-screen');
const contactNameInput = document.getElementById('contact-name-input');
const contactHeader = document.getElementById('contact-header-name');
const messageContainer = document.getElementById('message-container');
const messageInput = document.getElementById('message-input');
const userIdDisplay = document.getElementById('user-id-display');
const chatMain = document.getElementById('message-container');
const instructionContactName = document.getElementById('instruction-contact-name');
const contactAvatar = document.getElementById('contact-avatar');
const bgImageInput = document.getElementById('bg-image-input');

// Sender toggle state
let currentSender = 'me'; // 'me' or 'contact'

// -------------------- Firebase Initialization --------------------
async function initializeAppAndAuth() {
    setLogLevel('Debug');
    if(userIdDisplay) userIdDisplay.textContent = 'Authenticating...';
    try {
        const firebaseConfig = JSON.parse(typeof __firebase_config !== 'undefined'?__firebase_config:'{}');
        app = initializeApp(firebaseConfig);
        auth = getAuth(app);
        db = getFirestore(app);

        const initialAuthToken = typeof __initial_auth_token !== 'undefined'?__initial_auth_token:null;
        if(initialAuthToken) await signInWithCustomToken(auth, initialAuthToken);
        else await signInAnonymously(auth);

        onAuthStateChanged(auth, (user) => {
            if(user){
                userId = user.uid;
                isAuthReady = true;
                if(userIdDisplay) userIdDisplay.textContent = userId;
                loadInitialData();
                startRealtimeListener();
            } else {
                userId = null;
                isAuthReady = true;
                showScreen('setup');
            }
        });
    } catch(e){
        console.error("Firebase Init Error:", e);
        if(userIdDisplay) userIdDisplay.textContent='Error during Auth';
        showScreen('setup');
    }
}

// -------------------- Utility Functions --------------------
function showScreen(screen){
    setupScreen.classList.add('hidden');
    chatScreen.classList.add('hidden');
    if(screen==='setup') setupScreen.classList.remove('hidden');
    else if(screen==='chat') chatScreen.classList.remove('hidden');
}

function formatTime(timestamp){
    if(typeof timestamp==='string') return timestamp;
    const date = new Date(timestamp);
    return date.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',hour12:true}).toLowerCase().replace(' ','');
}

const doubleCheckmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="w-5 h-5 text-[#53BDEB] inline-block ml-1">
<path d="M11.897 16.32a.75.75 0 0 0 1.05.05l7.75-7.5a.75.75 0 0 0-1.06-1.06l-7.23 7.04-3.954-3.953a.75.75 0 0 0-1.06 1.06l4.47 4.47Z" />
<path d="M18.897 7.77a.75.75 0 0 0-1.06-1.06l-6.23 6.04-3.954-3.953a.75.75 0 0 0-1.06 1.06l4.47 4.47a.75.75 0 0 0 1.05.05l7.75-7.5Z" />
</svg>`;

// -------------------- Message Rendering --------------------
function renderMessages(){
    messageContainer.innerHTML='';
    if(chatBackground){
        chatMain.style.backgroundImage=`url('${chatBackground}')`;
        chatMain.style.backgroundSize='cover';
        chatMain.style.backgroundPosition='center';
    } else {
        chatMain.style.backgroundImage=`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 8 8'%3E%3Cg fill='%23646464' fill-opacity='0.05'%3E%3Cpath fill-rule='evenodd' d='M0 0h4v4H0z'/%3E%3C/g%3E%3C/svg%3E")`;
        chatMain.style.backgroundColor='#ECE5DD';
    }

    messages.forEach(msg=>{
        const item = document.createElement('div');
        if(msg.type==='date' || msg.type==='separator'){
            item.className='flex justify-center my-3';
            const bgColor = msg.type==='date'?'bg-gray-200 text-gray-600':'bg-yellow-400 text-gray-800';
            item.innerHTML=`<div class="${bgColor} text-xs font-semibold px-3 py-1 rounded-full shadow-sm">${msg.text}</div>`;
        } else if(msg.type==='header'){
            item.className='flex justify-start my-1';
            item.innerHTML=`<div class="ml-10 sm:ml-16"><a href="#" class="text-xs text-blue-500 hover:text-blue-700 underline">${msg.text}</a></div>`;
        } else {
            const isMe = msg.isMe;
            item.className=`flex mb-1 ${isMe?'justify-end':'justify-start'}`;
            const innerBubble = document.createElement('div');
            innerBubble.className=`max-w-[78%] px-3 py-1.5 text-[16px] leading-[20px] break-words relative group shadow-sm ${
                isMe ? 'bg-[#DCF8C6] rounded-[7.5px] rounded-tr-none ml-2 mt-1 mr-2 self-end' 
                     : 'bg-white rounded-[7.5px] rounded-tl-none ml-2 mt-1 mr-2 self-start'}`;
            const timeAndStatus = `<div class="text-[12px] text-gray-500 float-right ml-2 mt-1 inline-flex items-center">
                ${formatTime(msg.time)} ${isMe ? doubleCheckmarkSvg : ''}
            </div>`;
            innerBubble.innerHTML=`<span>${msg.text}</span>${timeAndStatus}`;
            item.appendChild(innerBubble);
        }
        messageContainer.appendChild(item);
    });
    messageContainer.scrollTop = messageContainer.scrollHeight;
}

// -------------------- Chat Data --------------------
async function updateChatData(data){
    if(!db || !userId) return;
    const docRef = doc(db, STORAGE_PATH(appId,userId));
    try {
        const docSnap = await getDoc(docRef);
        const update = {contactName, messages, chatBackground, ...data};
        if(docSnap.exists()) await updateDoc(docRef,update);
        else await setDoc(docRef,update);
    } catch(e){console.error("Error writing document: ",e);}
}

async function saveContactName(name){
    contactName=name;
    contactHeader.textContent=name;
    instructionContactName.textContent=name;
    await updateChatData({contactName:name,messages:[]});
}

async function loadInitialData(){
    if(!db || !userId) return;
    const docRef = doc(db, STORAGE_PATH(appId,userId));
    try{
        const docSnap = await getDoc(docRef);
        if(docSnap.exists()){
            const data = docSnap.data();
            contactName = data.contactName || 'Meta AI';
            messages = data.messages || [];
            chatBackground = localStorage.getItem('chatBackground') || data.chatBackground || '';
            contactNameInput.value = contactName;
            contactHeader.textContent = contactName;
            instructionContactName.textContent = contactName;
            renderMessages();
            showScreen('chat');
        } else { contactNameInput.value = contactName; showScreen('setup'); }
    } catch(e){console.error("Error reading doc: ",e); showScreen('setup'); }
}

function startRealtimeListener(){
    if(!db || !userId) return;
    const docRef = doc(db, STORAGE_PATH(appId,userId));
    onSnapshot(docRef,(docSnap)=>{
        if(docSnap.exists()){
            const data = docSnap.data();
            contactName=data.contactName || 'Meta AI';
            messages=data.messages || [];
            if(!localStorage.getItem('chatBackground')) chatBackground=data.chatBackground||'';
            contactNameInput.value=contactName;
            contactHeader.textContent=contactName;
            instructionContactName.textContent=contactName;
            renderMessages();
        }
    },(error)=>console.error("Realtime error:",error));
}

// -------------------- Sending Messages --------------------
function isMe(){ return currentSender==='me'; }

async function sendMessage(text){
    if(!text) return;
    const now = new Date();
    const timeString = now.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',hour12:true}).toLowerCase().replace(' ','');
    const newMessage = {type:'message', text:text, isMe:isMe(), time:timeString};
    messages.push(newMessage);
    renderMessages();
    await updateChatData({messages});
}

// -------------------- Event Listeners --------------------
// Start Chat
document.getElementById('start-chat-button').addEventListener('click', async ()=>{
    const name = contactNameInput.value.trim();
    const photoInput = document.getElementById("contact-photo-input");
    const avatarImg = document.getElementById("contact-avatar-img");
    if (photoInput.files && photoInput.files[0]) {
        const reader = new FileReader();
        reader.onload = (e) => {
            avatarImg.src = e.target.result;
            avatarImg.classList.remove("hidden");
            localStorage.setItem("contactProfilePhoto", e.target.result);
        };
        reader.readAsDataURL(photoInput.files[0]);
    } else avatarImg.classList.add("hidden");
    if(name){ await saveContactName(name); showScreen('chat'); }
});

// Send Message
document.getElementById('send-message-form').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const text = messageInput.value.trim();
    messageInput.value='';
    await sendMessage(text);
});

// Sender toggle
document.getElementById('sender-toggle').addEventListener('click', ()=>{
    currentSender = currentSender==='me'?'contact':'me';
    document.getElementById('sender-toggle-icon').textContent=currentSender==='me'?'👤':'🤖';
});

// Clear chat
document.getElementById('clear-chat-button').addEventListener('click', async ()=>{
    if(confirm("Clear chat history?")){
        messages=[];
        renderMessages();
        await updateChatData({messages:[]});
    }
});

// Background image upload
bgImageInput.addEventListener('change', (event)=>{
    const file = event.target.files[0];
    if(file){
        const reader = new FileReader();
        reader.onload=(e)=>{
            chatBackground=e.target.result;
            localStorage.setItem('chatBackground',chatBackground);
            renderMessages();
            updateChatData({chatBackground});
        };
        reader.readAsDataURL(file);
    }
});

// -------------------- Initialize --------------------
initializeAppAndAuth();

