import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion';
import { Volume2, ShieldAlert, Flame, BookOpen, Clock, X, Play, CheckCircle, Sparkles, Loader2, ArrowRight, Activity, CheckSquare, Search, Trash2, RotateCw, Bookmark, RotateCcw, ChevronDown, ChevronUp, TrendingUp, Info, Plus, Upload, Compass } from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabaseClient';
import { SafeImage } from '../components/SafeImage';
import { fetchVocabImage } from '../utils/imageHelper';
import { playClickSound, playSwipeSound, playSuccessSound, playMasterSound, playAgainSound, startDragSound, updateDragSound, stopDragSound } from '../utils/soundHelper';
import { speakEnglish } from '../utils/speechHelper';

const getWordLookupCandidates = (word) => {
  const cleaned = String(word || '').toLowerCase().replace(/[^a-z\s-]/g, '').trim();
  if (!cleaned) return [];
  const candidates = new Set([cleaned]);
  if (cleaned.endsWith('ies') && cleaned.length > 4) candidates.add(`${cleaned.slice(0, -3)}y`);
  if (cleaned.endsWith('es') && cleaned.length > 3) candidates.add(cleaned.slice(0, -2));
  if (cleaned.endsWith('s') && cleaned.length > 3) candidates.add(cleaned.slice(0, -1));
  if (cleaned.endsWith('ed') && cleaned.length > 4) {
    candidates.add(cleaned.slice(0, -2));
    candidates.add(cleaned.slice(0, -1));
  }
  if (cleaned.endsWith('ing') && cleaned.length > 5) {
    candidates.add(cleaned.slice(0, -3));
    candidates.add(`${cleaned.slice(0, -3)}e`);
  }
  return [...candidates].filter(Boolean);
};

const wordsMatchForLookup = (a, b) => {
  const aCandidates = getWordLookupCandidates(a);
  const bCandidates = getWordLookupCandidates(b);
  return aCandidates.some(candidate => bCandidates.includes(candidate));
};

// Premium white minimal finger pointer SVG component for tutorial highlights
const PremiumFingerPointer = ({ direction = 'down', scale = 1.0 }) => {
  let rotateDeg = 0;
  if (direction === 'up') rotateDeg = 0; // 👆
  if (direction === 'down') rotateDeg = 180; // 👇
  if (direction === 'left') rotateDeg = -90; // 👈
  if (direction === 'right') rotateDeg = 90; // 👉

  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `scale(${scale})` }}>
      {/* Radar pulse ripple effect */}
      <div 
        style={{
          position: 'absolute',
          width: '32px',
          height: '32px',
          borderRadius: '50%',
          border: '2px solid rgba(255, 255, 255, 0.75)',
          boxShadow: '0 0 10px rgba(255,255,255,0.3)',
          animation: 'radarPulsePurgeFinger 1.4s infinite ease-out',
          top: '-4px',
          left: '-2px',
          pointerEvents: 'none'
        }}
      />
      <svg
        width="34"
        height="34"
        viewBox="0 0 24 24"
        fill="rgba(255, 255, 255, 0.18)"
        stroke="white"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          transform: `rotate(${rotateDeg}deg)`,
          filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.65))',
          pointerEvents: 'none'
        }}
      >
        <path d="M10 14V6.5C10 5.67 10.67 5 11.5 5C12.33 5 13 5.67 13 6.5V12M13 12V8.5C13 7.67 13.67 7 14.5 7C15.33 7 16 7.67 16 8.5V12M16 12V9.5C16 8.67 16.67 8 17.5 8C18.33 8 19 8.67 19 9.5V15C19 18.31 16.31 21 13 21H11.5C9.01 21 7 18.99 7 16.5V13.62C7 13.06 7.45 12.6 8.01 12.62C8.52 12.64 8.93 13.06 8.95 13.57L9 14" />
      </svg>
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes radarPulsePurgeFinger {
          0% {
            transform: scale(0.5);
            opacity: 1;
            border-width: 3px;
          }
          100% {
            transform: scale(1.7);
            opacity: 0;
            border-width: 1px;
          }
        }
      `}} />
    </div>
  );
};


const cleanMediaUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('approved:')) return url.substring(9);
  return url;
};

const DISCOVERY_COLLECTIONS = [
  { name: 'Movie Words', accent: '#e11d48', fallbackWords: ['scene', 'script', 'sequel', 'trailer', 'cast', 'director', 'soundtrack', 'plot', 'genre', 'audience', 'dialogue', 'suspense', 'villain', 'character', 'screenplay', 'documentary', 'cinema', 'episode', 'review', 'subtitle'] },
  { name: 'Music Words', accent: '#8b5cf6', fallbackWords: ['melody', 'rhythm', 'chorus', 'verse', 'harmony', 'tempo', 'lyrics', 'album', 'concert', 'orchestra', 'instrument', 'vocalist', 'composer', 'acoustic', 'remix', 'playlist', 'recording', 'microphone'] },
  { name: 'Business Words', accent: '#059669', fallbackWords: ['revenue', 'profit', 'budget', 'strategy', 'client', 'customer', 'market', 'sales', 'contract', 'deadline', 'proposal', 'negotiate', 'investment', 'invoice', 'manager', 'target', 'campaign', 'partnership'] }
];
const DISCOVERY_PROMPT_INTERVAL_MS = 15 * 60 * 1000;
const DISCOVERY_ACTIVE_MS_KEY = 'memeng_discovery_active_ms';

const loadDiscoveryActiveMs = () => {
  try {
    const value = Number(localStorage.getItem(DISCOVERY_ACTIVE_MS_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch (error) {
    return 0;
  }
};

const saveDiscoveryActiveMs = (value) => {
  try {
    localStorage.setItem(DISCOVERY_ACTIVE_MS_KEY, String(Math.max(0, Math.floor(value))));
  } catch (error) {}
};

const shuffleItems = (items) => {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
};

const TODAY_INTERESTING_WORDS = [
  {
    word: 'ubiquitous',
    pos: 'adjective',
    cefrLevel: 'C2',
    meaning: JSON.stringify({
      word: 'ubiquitous',
      pos: 'adjective',
      cefrLevel: 'C2',
      _provider: 'Offline Curated',
      englishExplanation: {
        definition: 'Present, appearing, or found everywhere at the same time.',
        phrase: 'the ubiquitous smartphones',
        phraseMeaning: 'สมาร์ทโฟนที่มีอยู่ทุกหนทุกแห่ง'
      },
      thaiTranslation: {
        word: 'ที่มีอยู่ทุกหนทุกแห่ง',
        phrase: 'สมาร์ทโฟนที่มีอยู่ทุกหนทุกแห่ง'
      },
      scenes: [
        {
          situation: 'People looking at screens on a crowded train',
          dialogue: 'Smartphones have become ubiquitous in our daily lives.',
          meaning: 'สมาร์ทโฟนได้กลายเป็นสิ่งที่มีอยู่ทุกหนทุกแห่งในชีวิตประจำวันของเรา',
          thaiWordUsed: 'มีอยู่ทุกหนทุกแห่ง',
          imageTag: 'subway'
        }
      ],
      imagePrompts: ['smartphones everywhere', 'screens crowd train'],
      savedSceneImages: ['https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=500&auto=format&fit=crop']
    }),
    videoUrl: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=500&auto=format&fit=crop',
  },
  {
    word: 'pragmatic',
    pos: 'adjective',
    cefrLevel: 'C1',
    meaning: JSON.stringify({
      word: 'pragmatic',
      pos: 'adjective',
      cefrLevel: 'C1',
      _provider: 'Offline Curated',
      englishExplanation: {
        definition: 'Solving problems in a sensible way that suits the conditions, rather than obeying fixed theories.',
        phrase: 'a pragmatic approach',
        phraseMeaning: 'แนวทางที่เน้นการปฏิบัติจริง'
      },
      thaiTranslation: {
        word: 'ที่เน้นความเป็นจริง/ในทางปฏิบัติ',
        phrase: 'แนวทางที่เน้นการปฏิบัติจริง'
      },
      scenes: [
        {
          situation: 'A business meeting choosing a simple working solution',
          dialogue: 'We need to take a pragmatic approach to solve this issue.',
          meaning: 'เราจำเป็นต้องใช้วิธีการที่เป็นไปได้จริงเพื่อแก้ปัญหานี้',
          thaiWordUsed: 'เป็นไปได้จริง',
          imageTag: 'office'
        }
      ],
      imagePrompts: ['business strategy team', 'practical work solution'],
      savedSceneImages: ['https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=500&auto=format&fit=crop']
    }),
    videoUrl: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=500&auto=format&fit=crop',
  },
  {
    word: 'resilient',
    pos: 'adjective',
    cefrLevel: 'B2',
    meaning: JSON.stringify({
      word: 'resilient',
      pos: 'adjective',
      cefrLevel: 'B2',
      _provider: 'Offline Curated',
      englishExplanation: {
        definition: 'Able to quickly return to a previous good condition after problems or difficulties.',
        phrase: 'a resilient character',
        phraseMeaning: 'อุปนิสัยที่ยืดหยุ่นไม่ยอมแพ้'
      },
      thaiTranslation: {
        word: 'ที่ยืดหยุ่น/ฟื้นตัวเร็ว',
        phrase: 'อุปนิสัยที่ยืดหยุ่นไม่ยอมแพ้'
      },
      scenes: [
        {
          situation: 'A small plant growing through a crack in concrete',
          dialogue: 'She is resilient enough to bounce back from failure.',
          meaning: 'เธอยืดหยุ่นแข็งแกร่งพอที่จะลุกขึ้นใหม่จากความล้มเหลว',
          thaiWordUsed: 'ยืดหยุ่นแข็งแกร่ง',
          imageTag: 'plant'
        }
      ],
      imagePrompts: ['plant concrete crack', 'person rising up'],
      savedSceneImages: ['https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=500&auto=format&fit=crop']
    }),
    videoUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=500&auto=format&fit=crop',
  }
];

const COLLECTIONS_DATA = {
  'Movie Words': [
    {
      word: 'climax',
      pos: 'noun',
      cefrLevel: 'B2',
      meaning: JSON.stringify({
        word: 'climax',
        pos: 'noun',
        cefrLevel: 'B2',
        _provider: 'Offline Curated',
        englishExplanation: {
          definition: 'The most exciting or important part of a story, play, or movie, usually near the end.',
          phrase: 'reach a dramatic climax',
          phraseMeaning: 'เข้าสู่จุดไคลแม็กซ์ที่น่าตื่นเต้น'
        },
        thaiTranslation: {
          word: 'จุดสำคัญสุด/จุดไคลแม็กซ์',
          phrase: 'เข้าสู่จุดไคลแม็กซ์ที่น่าตื่นเต้น'
        },
        scenes: [
          {
            situation: 'A movie theater screen during an action battle scene',
            dialogue: 'The film reaches its dramatic climax in the final battle.',
            meaning: 'ภาพยนตร์เรื่องนี้มาถึงจุดสำคัญที่สุดในฉากต่อสู้สุดท้าย',
            thaiWordUsed: 'จุดสำคัญที่สุด',
            imageTag: 'theater'
          }
        ],
        imagePrompts: ['movie climax explosion', 'exciting movie end'],
        savedSceneImages: ['https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500&auto=format&fit=crop']
      }),
      videoUrl: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500&auto=format&fit=crop',
    },
    {
      word: 'protagonist',
      pos: 'noun',
      cefrLevel: 'C1',
      meaning: JSON.stringify({
        word: 'protagonist',
        pos: 'noun',
        cefrLevel: 'C1',
        _provider: 'Offline Curated',
        englishExplanation: {
          definition: 'The main character in a movie, play, story, or book.',
          phrase: 'the heroic protagonist',
          phraseMeaning: 'ตัวละครเอกที่เป็นผู้กล้า'
        },
        thaiTranslation: {
          word: 'ตัวเอกของเรื่อง/ตัวละครนำ',
          phrase: 'ตัวละครเอกที่เป็นผู้กล้า'
        },
        scenes: [
          {
            situation: 'A spotlight on a lead actor on a theatre stage',
            dialogue: 'The protagonist of the story struggles to save his city.',
            meaning: 'ตัวเอกของเรื่องดิ้นรนต่อสู้เพื่อกอบกู้เมืองของเขา',
            thaiWordUsed: 'ตัวเอกของเรื่อง',
            imageTag: 'stage'
          }
        ],
        imagePrompts: ['spotlight lead actor', 'hero story book'],
        savedSceneImages: ['https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=500&auto=format&fit=crop']
      }),
      videoUrl: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=500&auto=format&fit=crop',
    },
    {
      word: 'thriller',
      pos: 'noun',
      cefrLevel: 'B2',
      meaning: JSON.stringify({
        word: 'thriller',
        pos: 'noun',
        cefrLevel: 'B2',
        _provider: 'Offline Curated',
        englishExplanation: {
          definition: 'A book, play, or movie with an exciting story, especially about crime, mystery, or danger.',
          phrase: 'a suspenseful thriller',
          phraseMeaning: 'ภาพยนตร์ระทึกขวัญที่ตึงเครียด'
        },
        thaiTranslation: {
          word: 'หนังระทึกขวัญ/นิยายระทึกขวัญ',
          phrase: 'ภาพยนตร์ระทึกขวัญที่ตึงเครียด'
        },
        scenes: [
          {
            situation: 'A dark detective room with neon shadows',
            dialogue: 'I love watching mystery thrillers on rainy nights.',
            meaning: 'ฉันชอบดูภาพยนตร์ระทึกขวัญสืบสวนในคืนที่ฝนตก',
            thaiWordUsed: 'ภาพยนตร์ระทึกขวัญ',
            imageTag: 'neon'
          }
        ],
        imagePrompts: ['dark detective mystery', 'suspense movie shadow'],
        savedSceneImages: ['https://images.unsplash.com/photo-1509248961158-e54f6934749c?w=500&auto=format&fit=crop']
      }),
      videoUrl: 'https://images.unsplash.com/photo-1509248961158-e54f6934749c?w=500&auto=format&fit=crop',
    }
  ],
  'Music Words': [
    {
      word: 'harmony',
      pos: 'noun',
      cefrLevel: 'B2',
      meaning: JSON.stringify({
        word: 'harmony',
        pos: 'noun',
        cefrLevel: 'B2',
        _provider: 'Offline Curated',
        englishExplanation: {
          definition: 'The combination of different musical notes played or sung at the same time to produce a pleasing sound.',
          phrase: 'sing in perfect harmony',
          phraseMeaning: 'ร้องเพลงประสานเสียงอย่างสมบูรณ์แบบ'
        },
        thaiTranslation: {
          word: 'ความประสานเสียง/ความกลมกลืน',
          phrase: 'ร้องเพลงประสานเสียงอย่างสมบูรณ์แบบ'
        },
        scenes: [
          {
            situation: 'A choir singing together on stage',
            dialogue: 'Their voices blended in beautiful harmony during the show.',
            meaning: 'เสียงของพวกเขาผสานเข้าด้วยกันอย่างสอดประสานสวยงามในระหว่างการแสดง',
            thaiWordUsed: 'สอดประสาน',
            imageTag: 'choir'
          }
        ],
        imagePrompts: ['choir stage singing', 'harmony musical notes'],
        savedSceneImages: ['https://images.unsplash.com/photo-1511192336575-5a79af67a629?w=500&auto=format&fit=crop']
      }),
      videoUrl: 'https://images.unsplash.com/photo-1511192336575-5a79af67a629?w=500&auto=format&fit=crop',
    },
    {
      word: 'rhythm',
      pos: 'noun',
      cefrLevel: 'B1',
      meaning: JSON.stringify({
        word: 'rhythm',
        pos: 'noun',
        cefrLevel: 'B1',
        _provider: 'Offline Curated',
        englishExplanation: {
          definition: 'A strong, regular, repeated pattern of movement or sound in music.',
          phrase: 'a catchy drum rhythm',
          phraseMeaning: 'จังหวะกลองที่ติดหู'
        },
        thaiTranslation: {
          word: 'จังหวะดนตรี/ท่วงทำนอง',
          phrase: 'จังหวะกลองที่ติดหู'
        },
        scenes: [
          {
            situation: 'A drummer playing a snare drum energetically',
            dialogue: 'Just tap your feet to the rhythm of the drums.',
            meaning: 'แค่เคาะเท้าตามจังหวะของกลองก็พอ',
            thaiWordUsed: 'จังหวะ',
            imageTag: 'drummer'
          }
        ],
        imagePrompts: ['snare drum player', 'foot tapping music'],
        savedSceneImages: ['https://images.unsplash.com/photo-1519892300165-cb5542fb47c7?w=500&auto=format&fit=crop']
      }),
      videoUrl: 'https://images.unsplash.com/photo-1519892300165-cb5542fb47c7?w=500&auto=format&fit=crop',
    },
    {
      word: 'crescendo',
      pos: 'noun',
      cefrLevel: 'C2',
      meaning: JSON.stringify({
        word: 'crescendo',
        pos: 'noun',
        cefrLevel: 'C2',
        _provider: 'Offline Curated',
        englishExplanation: {
          definition: 'A gradual increase in loudness in a piece of music, or a peak of excitement.',
          phrase: 'build to a crescendo',
          phraseMeaning: 'ค่อยๆ ดังขึ้นเรื่อยๆ จนถึงจุดพีค'
        },
        thaiTranslation: {
          word: 'การเพิ่มความดังของเสียงดนตรี/จุดดนตรีดังสุด',
          phrase: 'ค่อยๆ ดังขึ้นเรื่อยๆ จนถึงจุดพีค'
        },
        scenes: [
          {
            situation: 'An orchestra conductor waving baton passionately',
            dialogue: 'The orchestra built up to a powerful crescendo.',
            meaning: 'วงออเคสตราค่อยๆ เพิ่มเสียงบรรเลงให้ดังสุดขีดอย่างทรงพลัง',
            thaiWordUsed: 'เพิ่มเสียงบรรเลงให้ดังสุดขีด',
            imageTag: 'conductor'
          }
        ],
        imagePrompts: ['orchestra conductor baton', 'crescendo peak music'],
        savedSceneImages: ['https://images.unsplash.com/photo-1465847899084-d164df4dedc6?w=500&auto=format&fit=crop']
      }),
      videoUrl: 'https://images.unsplash.com/photo-1465847899084-d164df4dedc6?w=500&auto=format&fit=crop',
    }
  ],
  'Business Words': [
    {
      word: 'revenue',
      pos: 'noun',
      cefrLevel: 'C1',
      meaning: JSON.stringify({
        word: 'revenue',
        pos: 'noun',
        cefrLevel: 'C1',
        _provider: 'Offline Curated',
        englishExplanation: {
          definition: 'The total income/money generated by a business from sales of goods or services.',
          phrase: 'boost annual revenue',
          phraseMeaning: 'เพิ่มรายได้ประจำปี'
        },
        thaiTranslation: {
          word: 'รายได้/รายรับ',
          phrase: 'เพิ่มรายได้ประจำปี'
        },
        scenes: [
          {
            situation: 'A tablet showing rising financial bar charts',
            dialogue: 'Our company has increased its annual revenue by twenty percent.',
            meaning: 'บริษัทของเราได้เพิ่มรายได้ประจำปีขึ้นอีกร้อยละยี่สิบ',
            thaiWordUsed: 'รายได้ประจำปี',
            imageTag: 'charts'
          }
        ],
        imagePrompts: ['financial bar charts tablet', 'business sales cash'],
        savedSceneImages: ['https://images.unsplash.com/photo-1551836022-d5d88e9218df?w=500&auto=format&fit=crop']
      }),
      videoUrl: 'https://images.unsplash.com/photo-1551836022-d5d88e9218df?w=500&auto=format&fit=crop',
    },
    {
      word: 'equity',
      pos: 'noun',
      cefrLevel: 'C1',
      meaning: JSON.stringify({
        word: 'equity',
        pos: 'noun',
        cefrLevel: 'C1',
        _provider: 'Offline Curated',
        englishExplanation: {
          definition: 'The value of a company shares, or the state of being fair and impartial.',
          phrase: 'hold company equity',
          phraseMeaning: 'ถือหุ้นหรือส่วนของเจ้าของในบริษัท'
        },
        thaiTranslation: {
          word: 'หุ้น/ส่วนของผู้ถือหุ้น/ความเท่าเทียม',
          phrase: 'ถือหุ้นหรือส่วนของเจ้าของในบริษัท'
        },
        scenes: [
          {
            situation: 'A business owner signing a share contract document',
            dialogue: 'He was given some equity in the startup as a reward.',
            meaning: 'เขาได้รับส่วนแบ่งหุ้นในบริษัทสตาร์ทอัพเป็นรางวัลตอบแทน',
            thaiWordUsed: 'ส่วนแบ่งหุ้น',
            imageTag: 'contract'
          }
        ],
        imagePrompts: ['owner sign document contract', 'scales of equity fairness'],
        savedSceneImages: ['https://images.unsplash.com/photo-1450133064473-71024230f91b?w=500&auto=format&fit=crop']
      }),
      videoUrl: 'https://images.unsplash.com/photo-1450133064473-71024230f91b?w=500&auto=format&fit=crop',
    },
    {
      word: 'synergy',
      pos: 'noun',
      cefrLevel: 'C2',
      meaning: JSON.stringify({
        word: 'synergy',
        pos: 'noun',
        cefrLevel: 'C2',
        _provider: 'Offline Curated',
        englishExplanation: {
          definition: 'The extra energy, power, or effectiveness created when two or more people or organizations work together.',
          phrase: 'create powerful team synergy',
          phraseMeaning: 'สร้างพลังการทำงานร่วมกันอย่างแข็งแกร่ง'
        },
        thaiTranslation: {
          word: 'การประสานพลัง/การทำงานร่วมกันแบบเสริมพลัง',
          phrase: 'สร้างพลังการทำงานร่วมกันอย่างแข็งแกร่ง'
        },
        scenes: [
          {
            situation: 'Three team members stacking hands together in unity',
            dialogue: 'The merger will create powerful synergy between the teams.',
            meaning: 'การควบรวมกิจการจะสร้างการประสานพลังงานที่ยอดเยี่ยมระหว่างสองทีม',
            thaiWordUsed: 'การประสานพลังงาน',
            imageTag: 'unity'
          }
        ],
        imagePrompts: ['hands stacked unity team', 'synergy puzzle fit'],
        savedSceneImages: ['https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=500&auto=format&fit=crop']
      }),
      videoUrl: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=500&auto=format&fit=crop',
    }
  ]
};

const parseMeaningField = (meaning) => {
  if (!meaning) return {};
  if (typeof meaning === 'object') return meaning;
  if (typeof meaning === 'string') {
    if (meaning.startsWith('{')) {
      try {
        return JSON.parse(meaning);
      } catch (e) {
        return {};
      }
    }
    return { definition: meaning };
  }
  return {};
};

const irregularVerbs = {
  be: ['am/is/are', 'was/were', 'been'],
  go: ['go', 'went', 'gone'],
  write: ['write', 'wrote', 'written'],
  eat: ['eat', 'ate', 'eaten'],
  do: ['do', 'did', 'done'],
  make: ['make', 'made', 'made'],
  see: ['see', 'saw', 'seen'],
  take: ['take', 'took', 'taken'],
  come: ['come', 'came', 'come'],
  give: ['give', 'gave', 'given'],
 find: ['find', 'found', 'found'],
  think: ['think', 'thought', 'thought'],
  tell: ['tell', 'told', 'told'],
  say: ['say', 'said', 'said'],
  run: ['run', 'ran', 'run'],
  speak: ['speak', 'spoke', 'spoken'],
  sing: ['sing', 'sang', 'sung'],
  break: ['break', 'broke', 'broken'],
  choose: ['choose', 'chose', 'chosen'],
  know: ['know', 'knew', 'known'],
  buy: ['buy', 'bought', 'bought'],
  bring: ['bring', 'brought', 'brought'],
  get: ['get', 'got', 'gotten'],
  begin: ['begin', 'began', 'begun'],
  drink: ['drink', 'drank', 'drunk'],
  drive: ['drive', 'drove', 'driven'],
  fall: ['fall', 'fell', 'fallen'],
  fly: ['fly', 'flew', 'flown'],
  forget: ['forget', 'forgot', 'forgotten'],
  grow: ['grow', 'grew', 'grown'],
  hide: ['hide', 'hid', 'hidden'],
  ride: ['ride', 'rode', 'ridden'],
  rise: ['rise', 'rose', 'risen'],
  shake: ['shake', 'shook', 'shaken'],
  steal: ['steal', 'stole', 'stolen'],
  swear: ['swear', 'swore', 'sworn'],
  swim: ['swim', 'swam', 'swum'],
  throw: ['throw', 'threw', 'thrown'],
  wake: ['wake', 'woke', 'woken'],
  wear: ['wear', 'wore', 'worn'],
  keep: ['keep', 'kept', 'kept'],
  leave: ['leave', 'left', 'left'],
  lose: ['lose', 'lost', 'lost'],
  meet: ['meet', 'met', 'met'],
  read: ['read', 'read', 'read'],
  send: ['send', 'sent', 'sent'],
  sleep: ['sleep', 'slept', 'slept'],
  spend: ['spend', 'spent', 'spent'],
  build: ['build', 'built', 'built'],
  feel: ['feel', 'felt', 'felt'],
  hear: ['hear', 'heard', 'heard'],
  hold: ['hold', 'held', 'held'],
  pay: ['pay', 'paid', 'paid'],
  sell: ['sell', 'sold', 'sold'],
  sit: ['sit', 'sat', 'sat'],
  stand: ['stand', 'stood', 'stood'],
  win: ['win', 'won', 'won'],
  catch: ['catch', 'caught', 'caught'],
  fight: ['fight', 'fought', 'fought'],
  teach: ['teach', 'taught', 'taught'],
  understand: ['understand', 'understood', 'understood'],
  cut: ['cut', 'cut', 'cut'],
  hit: ['hit', 'hit', 'hit'],
  hurt: ['hurt', 'hurt', 'hurt'],
  let: ['let', 'let', 'let'],
  put: ['put', 'put', 'put'],
  set: ['set', 'set', 'set'],
  shut: ['shut', 'shut', 'shut'],
  cost: ['cost', 'cost', 'cost']
};

const getRegularVerbForms = (word) => {
  const w = word.toLowerCase().trim();
  if (w.endsWith('e')) {
    return [w, w + 'd', w + 'd'];
  }
  if (w.endsWith('y') && w.length > 1 && !['a','e','i','o','u'].includes(w[w.length - 2])) {
    const base = w.slice(0, -1);
    return [w, base + 'ied', base + 'ied'];
  }
  const vowels = ['a','e','i','o','u'];
  if (w.length >= 3) {
    const lastChar = w[w.length - 1];
    const secondLast = w[w.length - 2];
    const thirdLast = w[w.length - 3];
    const isLastConsonant = !vowels.includes(lastChar) && !['w','x','y'].includes(lastChar);
    const isSecondLastVowel = vowels.includes(secondLast);
    const isThirdLastConsonant = !vowels.includes(thirdLast);
    if (isLastConsonant && isSecondLastVowel && isThirdLastConsonant) {
      if (w.endsWith('er') || w.endsWith('en') || w.endsWith('open') || w.endsWith('limit')) {
        return [w, w + 'ed', w + 'ed'];
      }
      return [w, w + lastChar + 'ed', w + lastChar + 'ed'];
    }
  }
  return [w, w + 'ed', w + 'ed'];
};

const getVerbForms = (word, pos) => {
  if (!word) return null;
  const w = word.toLowerCase().trim();
  const p = (pos || '').toLowerCase().trim();
  const isExcluded = p.includes('adverb') || p.includes('adj') || p.includes('prep') || p.includes('conj') || p.includes('pron') || p === 'noun' || p === 'n' || p === 'n.';
  const isVerb = (p === 'v' || p === 'verb' || p.startsWith('v.') || p.includes('verb') || p.includes('/v') || p.includes(' v ')) && !isExcluded;
  if (!isVerb) return null;
  
  // Check if it's any form of an irregular verb
  for (const key in irregularVerbs) {
    const forms = irregularVerbs[key];
    if (forms.includes(w)) {
      return forms;
    }
  }

  return getRegularVerbForms(w);
};

const getCategory = (wordObj) => {
  if (!wordObj) return 'Daily Life';
  if (wordObj.category) return wordObj.category;
  const word = wordObj.word || '';
  if (word.length >= 9) return 'Academic';
  if (['manage', 'market', 'trade', 'value', 'price', 'compete'].some(k => word.includes(k))) return 'Business';
  return 'Daily Life';
};

const getNextReviewText = (nextReviewDate) => {
  if (!nextReviewDate) return 'No review';
  const diffMs = new Date(nextReviewDate) - new Date();
  if (diffMs <= 0) return 'Due';
  
  const diffMins = Math.round(diffMs / (1000 * 60));
  if (diffMins < 60) return `Next:${diffMins}m`;
  
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  if (diffHours < 24) return `Next:${diffHours}h`;
  
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  return `Next:${diffDays}d`;
};

const shortenPos = (pos) => {
  if (!pos) return 'n.';
  const p = pos.toLowerCase().trim();
  if (p.startsWith('noun')) return 'n.';
  if (p.startsWith('verb')) return 'v.';
  if (p.startsWith('adject')) return 'adj.';
  if (p.startsWith('adverb')) return 'adv.';
  if (p.startsWith('prep')) return 'prep.';
  if (p.startsWith('conj')) return 'conj.';
  if (p.startsWith('pron')) return 'pron.';
  if (p.startsWith('interj')) return 'int.';
  return p;
};

const renderHighlightedText = (text, targetWord) => {
  if (!text) return '';
  const strText = typeof text === 'string' ? text : JSON.stringify(text);
  const boldParts = strText.split('**');
  return boldParts.map((part, idx) => {
    if (idx % 2 === 1) {
      return (
        <span key={`bold-${idx}`} style={{ color: '#ef4444', fontWeight: 900 }}>
          {part}
        </span>
      );
    }
    
    if (!targetWord) return part;
    const escapedWord = targetWord.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    const regex = new RegExp(`(\\b${escapedWord}\\b|\\b${escapedWord}s?\\b)`, 'gi');
    const subParts = part.split(regex);
    
    if (subParts.length === 1) return part;
    
    return subParts.map((subPart, subIdx) => {
      const isMatch = subPart.toLowerCase() === targetWord.toLowerCase() || 
                      subPart.toLowerCase() === (targetWord.toLowerCase() + 's');
      if (isMatch) {
        return (
          <span key={`match-${idx}-${subIdx}`} style={{ color: '#ef4444', fontWeight: 900 }}>
            {subPart}
          </span>
        );
      }
      return subPart;
    });
  });
};

const renderInteractiveSentence = (text, targetWord, onWordClick) => {
  if (!text) return '';
  const strText = typeof text === 'string' ? text : JSON.stringify(text);
  const parts = strText.split(/(\s+|[.,\/#!$%\^&\*;:{}=\-_`~()?"'])/g).filter(Boolean);
  
  return parts.map((part, idx) => {
    if (/^\s+$/.test(part) || /^[.,\/#!$%\^&\*;:{}=\-_`~()?"']$/.test(part)) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    
    const isTarget = targetWord && (
      part.toLowerCase() === targetWord.toLowerCase() || 
      part.toLowerCase() === (targetWord.toLowerCase() + 's') ||
      part.toLowerCase() === (targetWord.toLowerCase() + 'ed') ||
      part.toLowerCase() === (targetWord.toLowerCase() + 'ing')
    );
    
    const style = {
      color: isTarget ? '#ef4444' : 'inherit',
      fontWeight: isTarget ? 900 : 'inherit',
      cursor: 'pointer',
      display: 'inline',
      transition: 'color 0.15s, background 0.15s',
      borderRadius: '4px',
      padding: '0'
    };

    return (
      <span
        key={idx}
        id={
          part.toLowerCase() === 'greeting' 
            ? 'tutorial-word-greeting' 
            : part.toLowerCase() === 'today'
            ? 'tutorial-word-today'
            : undefined
        }
        className="interactive-word"
        role="button"
        style={style}
        onClick={(e) => {
          e.stopPropagation();
          onWordClick(part);
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
          if (!isTarget) e.currentTarget.style.color = '#f97316';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.color = isTarget ? '#ef4444' : 'inherit';
        }}
      >
        {part}
      </span>
    );
  });
};

const maskWord = (text, word) => {
  if (!text || !word) return '';
  const strText = typeof text === 'string' ? text : JSON.stringify(text);
  const strWord = typeof word === 'string' ? word : JSON.stringify(word);
  const escaped = strWord.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
  const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
  return strText.replace(regex, '[_____]');
};

const renderHighlightedThaiText = (thaiSentence, thaiWord) => {
  if (!thaiSentence) return '';
  if (!thaiWord) return thaiSentence;
  
  const strThaiSentence = typeof thaiSentence === 'string' ? thaiSentence : JSON.stringify(thaiSentence);
  const strThaiWord = typeof thaiWord === 'string' ? thaiWord : JSON.stringify(thaiWord);

  const words = strThaiWord
    .split(/[,/|]|\s*หรือ\s*/)
    .map(w => w.trim())
    .filter(Boolean);
  if (words.length === 0) return strThaiSentence;
  words.sort((a, b) => b.length - a.length);
  const escaped = words.map(w => w.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')).join('|');
  const parts = strThaiSentence.split(new RegExp(`(${escaped})`, 'g'));
  return parts.map((part, idx) => {
    const isMatch = words.some(w => w === part);
    return isMatch ? (
      <span key={`thai-match-${idx}`} style={{ color: '#10b981', fontWeight: 900 }}>
        {part}
      </span>
    ) : (
      part
    );
  });
};

const ReviewOptionButton = ({ onClick, disabled, label, color, icon: Icon, isLoading, id }) => {
  const [hovered, setHovered] = useState(false);
  
  const baseBg = 'rgba(255, 255, 255, 0.03)';
  const baseBorder = '1px solid rgba(255, 255, 255, 0.08)';
  const baseColor = '#cbd5e1';

  let bg = baseBg;
  let border = baseBorder;
  let textColor = baseColor;
  let boxShadow = 'none';

  // Define premium gradients and glows for hover state
  const hoverGradients = {
    Learning: 'linear-gradient(135deg, #94a3b8 0%, #475569 100%)',
    Hard: 'linear-gradient(135deg, #f87171 0%, #dc2626 100%)',
    Normal: 'linear-gradient(135deg, #34d399 0%, #059669 100%)',
    Easy: 'linear-gradient(135deg, #60a5fa 0%, #2563eb 100%)',
    newWords: 'linear-gradient(135deg, #c084fc 0%, #7c3aed 100%)'
  };

  const hoverShadows = {
    Learning: '0 0 15px rgba(148, 163, 184, 0.45)',
    Hard: '0 0 15px rgba(239, 68, 68, 0.45)',
    Normal: '0 0 15px rgba(16, 185, 129, 0.45)',
    Easy: '0 0 15px rgba(59, 130, 246, 0.45)',
    newWords: '0 0 15px rgba(167, 139, 250, 0.45)'
  };

  const hoverBorders = {
    Learning: '1px solid #475569',
    Hard: '1px solid #dc2626',
    Normal: '1px solid #059669',
    Easy: '1px solid #2563eb',
    newWords: '1px solid #7c3aed'
  };

  const stageId = id || (label === '+5' ? 'newWords' : label);

  if (hovered && !disabled) {
    bg = hoverGradients[stageId] || `linear-gradient(135deg, ${color} 0%, ${color}dd 100%)`;
    border = hoverBorders[stageId] || `1px solid ${color}`;
    textColor = '#ffffff';
    boxShadow = hoverShadows[stageId] || `0 0 15px ${color}50`;
  }

  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onClick();
      }}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        padding: '0.5rem 1rem',
        fontSize: '0.78rem',
        fontWeight: 900,
        background: bg,
        border: border,
        color: textColor,
        borderRadius: '24px',
        cursor: disabled ? 'default' : 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '4px',
        opacity: disabled ? 0.35 : 1,
        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        outline: 'none',
        boxShadow: boxShadow,
        flex: '1 1 auto',
        minWidth: '70px',
        height: '32px',
        overflow: 'hidden',
        transform: 'translateZ(0)',
        WebkitTransform: 'translateZ(0)',
        backgroundClip: 'padding-box'
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', textAlign: 'center', fontWeight: 900 }}>
        {Icon && <Icon size={12} fill={hovered && !disabled ? '#ffffff' : 'currentColor'} color="transparent" style={{ transition: 'all 0.2s' }} />}
        {label}
      </span>
      {isLoading && <Loader2 size={12} className="spin" style={{ marginLeft: '4px' }} />}
    </button>
  );
};

const Purge = () => {
  const { vocab: rawVocab, updateWordSrs, getProjectedIntervals, streak, loading, deleteWordFromDeck, addNewCurriculumWords, warmCurriculumBuffer, updateWordProperties, activeCurriculum, addWordToDeck, getAiWordRichDetails, curriculumWords, uploadUserCardImage, updateUserCardOverride, syncDiagnostics, syncNow } = useVocab();
  const vocab = useMemo(() => {
    return rawVocab.filter(item => {
      if (activeCurriculum === 'Self-Study only') {
        return !item.curriculum || item.curriculum === 'Self-Study only';
      }
      return item.curriculum === activeCurriculum || (item.word && curriculumWords && curriculumWords.has(item.word.toLowerCase().trim()));
    });
  }, [rawVocab, activeCurriculum, curriculumWords]);
  const { theme } = useTheme();
  const navigate = useNavigate();
  const { isAnonymous, isLiffMode, user } = useAuth();
  const liffInitialSyncRef = useRef('');

  useEffect(() => {
    if (!isLiffMode || !user?.id || liffInitialSyncRef.current === user.id) {
      return;
    }
    liffInitialSyncRef.current = user.id;
    void syncNow();
  }, [isLiffMode, syncNow, user?.id]);

  const speakText = (text) => {
    speakEnglish(text);
  };

  // local active queue for this study session
  const [sessionQueue, setSessionQueue] = useState([]);
  const [isMasterHolding, setIsMasterHolding] = useState(false);
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, message: '', onConfirm: null });
  const [isInitialized, setIsInitialized] = useState(false);
  const [isStudying, setIsStudying] = useState(false);
  const [isCustomSession, setIsCustomSession] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem('memeng_is_studying', isStudying ? 'true' : 'false');
    } catch (e) {
      console.warn("Failed to set localStorage", e);
    }
    return () => {
      try {
        localStorage.removeItem('memeng_is_studying');
      } catch (e) {
        console.warn("Failed to remove localStorage", e);
      }
    };
  }, [isStudying]);

  const [startHovered, setStartHovered] = useState(false);
  const [showStartMenu, setShowStartMenu] = useState(false);
  const [isLoadingNewWords, setIsLoadingNewWords] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [totalHovered, setTotalHovered] = useState(false);
  const [dueHovered, setDueHovered] = useState(false);
  const [regenCount, setRegenCount] = useState(0);
  const [showCustomImageOptions, setShowCustomImageOptions] = useState(false);
  const [revealedCardIds, setRevealedCardIds] = useState({});
  const [isImageHovered, setIsImageHovered] = useState(false);
  const [activeReviewImageUrl, setActiveReviewImageUrl] = useState('');
  const [showStats, setShowStats] = useState(false);
  const [hoveredSrs, setHoveredSrs] = useState(null);
  const [tutorialStep, setTutorialStep] = useState(null);
  const [showMasterHint, setShowMasterHint] = useState(false);
  const masterHintKey = `memeng_master_hint_seen_${user?.id || 'guest'}`;
  const masterHintProgressKey = `memeng_master_hint_progress_${user?.id || 'guest'}`;

  useEffect(() => {
    if (regenCount >= 6) {
      setShowCustomImageOptions(true);
      setRegenCount(0);
    }
  }, [regenCount]);

  const pressTimerRef = useRef(null);
  const isLongPressRef = useRef(false);
  const touchActiveRef = useRef(false);
  const masterPressTimerRef = useRef(null);
  const masterGlowTimerRef = useRef(null);
  const masterLongPressTriggeredRef = useRef(false);

  const startPress = (e, isTouch) => {
    e.stopPropagation();
    setStartHovered(true);
    if (isTouch) {
      touchActiveRef.current = true;
    } else if (touchActiveRef.current) {
      return;
    }

    isLongPressRef.current = false;

    pressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      setShowStartMenu(prev => !prev);
      playClickSound();
      if (navigator.vibrate) {
        try {
          navigator.vibrate(50);
        } catch (err) {}
      }
    }, 500);
  };

  const endPress = (e, isTouch) => {
    e.stopPropagation();
    setStartHovered(false);
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }

    if (isTouch) {
      setTimeout(() => {
        touchActiveRef.current = false;
      }, 100);
    }

    if (!isLongPressRef.current) {
      const due = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
      setSessionQueue(due);
      if (due.length > 0) {
        playClickSound();
        if (isAnonymous) {
          setShowGuestModePopup(true);
        } else {
          setIsStudying(true);
        }
      }
    }
  };

  const cancelPress = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    setStartHovered(false);
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const clearMasterPress = () => {
    if (masterPressTimerRef.current) {
      clearTimeout(masterPressTimerRef.current);
      masterPressTimerRef.current = null;
    }
    if (masterGlowTimerRef.current) {
      clearTimeout(masterGlowTimerRef.current);
      masterGlowTimerRef.current = null;
    }
    setIsMasterHolding(false);
  };

  const startMasterPress = (event) => {
    const target = event.target;
    if (
      !wordObj ||
      revealStep === 0 ||
      tutorialStep === 10 ||
      (target && (target.closest('button') || target.closest('a') || target.closest('svg') || target.closest('[role="button"]')))
    ) {
      return;
    }

    clearMasterPress();
    masterLongPressTriggeredRef.current = false;

    // 1. Delay the visual glow by 250ms to prevent flickering on normal taps
    masterGlowTimerRef.current = setTimeout(() => {
      setIsMasterHolding(true);
    }, 250);

    // 2. Start the master transition timer (1.0 second total)
    masterPressTimerRef.current = setTimeout(() => {
      masterLongPressTriggeredRef.current = true;
      setIsMasterHolding(false);
      playMasterSound();
      
      if (navigator.vibrate) {
        try {
          navigator.vibrate([80, 50, 120]);
        } catch (err) {}
      }
      
      // Show the MASTERED stamp overlay
      setFlickSelection({
        label: 'MASTERED',
        interval: 'Retired',
        count: 4
      });

      // Delay going to the next card by 1 second so the user can enjoy the stamp
      setTimeout(() => {
        handleSrsChoice('master');
        setFlickSelection(null);
      }, 1000);
    }, 1000);
  };

  useEffect(() => {
    return () => clearMasterPress();
  }, []);

  const highlightThaiTranslation = (sentence, translation) => {
    if (!sentence) return '';
    if (!translation) return sentence;
    const index = sentence.indexOf(translation);
    if (index === -1) return sentence;
    const before = sentence.substring(0, index);
    const match = sentence.substring(index, index + translation.length);
    const after = sentence.substring(index + translation.length);
    return (
      <>
        {before}
        <span style={{ color: '#facc15', fontWeight: 800 }}>{match}</span>
        {after}
      </>
    );
  };
  const [unlockedWords, setUnlockedWords] = useState([]);
  const [savingUnlockAction, setSavingUnlockAction] = useState(null);
  const [selectedUnlockIds, setSelectedUnlockIds] = useState({});
  const [flippedUnlockIds, setFlippedUnlockIds] = useState({});
  const [showInterestingModal, setShowInterestingModal] = useState(false);
  const [flippedInterestingWords, setFlippedInterestingWords] = useState({});
  const [selectedInterestingWords, setSelectedInterestingWords] = useState({});
  const [interestingWords, setInterestingWords] = useState([]);
  const [showCollectionChoice, setShowCollectionChoice] = useState(false);
  const [showCollectionImport, setShowCollectionImport] = useState(false);
  const [selectedCollection, setSelectedCollection] = useState(null);
  const [flippedCollectionWords, setFlippedCollectionWords] = useState({});
  const [selectedCollectionWords, setSelectedCollectionWords] = useState({});
  const [activeCollectionWords, setActiveCollectionWords] = useState([]);
  const [collectionCategories, setCollectionCategories] = useState(() => shuffleItems(DISCOVERY_COLLECTIONS));
  const [isCollectionLoading, setIsCollectionLoading] = useState(false);
  const [showGuestModePopup, setShowGuestModePopup] = useState(false);
  const collectionActiveMsRef = useRef(loadDiscoveryActiveMs());
  const collectionPromptDueRef = useRef(collectionActiveMsRef.current >= DISCOVERY_PROMPT_INTERVAL_MS);
  // Collection cards are prepared off-screen so this prompt opens instantly.
  const collectionPrefetchRef = useRef(new Map());
  const collectionPrefetchingRef = useRef(new Set());
  const lowGraphics = false;
  const [addedProgress, setAddedProgress] = useState(null);
  
  const [tooltipStack, setTooltipStack] = useState([]);
  const [toastMessage, setToastMessage] = useState(null);
  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  const currentTooltip = tooltipStack[tooltipStack.length - 1];
  const activeTooltipWord = currentTooltip?.word || null;
  const tooltipDetails = currentTooltip?.details || null;
  const isSearchingTooltipWord = currentTooltip?.loading || false;
  const [isAddingTooltipWord, setIsAddingTooltipWord] = useState(false);
  const [tooltipLexicalFallback, setTooltipLexicalFallback] = useState({});
  // showThai toggle removed, defaults to true/always show when revealed
  const showThai = true;
  const wordObj = sessionQueue[0];

  useEffect(() => {
    const targetWord = activeTooltipWord?.toLowerCase().trim();
    const currentWord = wordObj?.word?.toLowerCase().trim();
    if (!targetWord || !currentWord || !wordsMatchForLookup(targetWord, currentWord)) return;

    const activeRich = tooltipDetails?.rawDetails || (wordObj ? parseMeaningField(wordObj.meaning) : {});
    const hasBuiltInLexical =
      (Array.isArray(activeRich?.synonyms) && activeRich.synonyms.length > 0) ||
      (Array.isArray(activeRich?.nearWords) && activeRich.nearWords.length > 0) ||
      (Array.isArray(activeRich?.wordFamily) && activeRich.wordFamily.length > 0);
    if (hasBuiltInLexical || tooltipLexicalFallback[targetWord]?.status === 'loaded' || tooltipLexicalFallback[targetWord]?.status === 'loading') {
      return;
    }

    const cleanCandidate = (value) => {
      if (!value || typeof value !== 'string') return null;
      const cleaned = value.toLowerCase().replace(/[^a-z\s-]/g, '').trim();
      if (!cleaned || cleaned.length > 28 || cleaned.split(/\s+/).length > 3) return null;
      return cleaned;
    };
    const uniqueWords = (items, max = 6) => {
      const seen = new Set();
      const result = [];
      for (const item of items || []) {
        const candidate = cleanCandidate(item?.word || item);
        if (!candidate || candidate === targetWord || seen.has(candidate)) continue;
        seen.add(candidate);
        result.push(candidate);
        if (result.length >= max) break;
      }
      return result;
    };
    const fetchDatamuse = async (query) => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 3200);
      try {
        const response = await fetch(`https://api.datamuse.com/words?${query}`, {
          signal: controller.signal
        });
        if (!response.ok) return [];
        const data = await response.json();
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    let cancelled = false;
    setTooltipLexicalFallback(prev => ({
      ...prev,
      [targetWord]: { status: 'loading', synonyms: [], nearWords: [], wordFamily: [] }
    }));

    (async () => {
      try {
        const encoded = encodeURIComponent(targetWord);
        const [synonymsRaw, relatedRaw, triggerRaw, meansLikeRaw, familyRaw] = await Promise.all([
          fetchDatamuse(`rel_syn=${encoded}&max=12`),
          fetchDatamuse(`rel_trg=${encoded}&max=12`),
          fetchDatamuse(`ml=${encoded}&max=12`),
          fetchDatamuse(`ml=${encoded}&topics=${encoded}&max=12`),
          fetchDatamuse(`sp=${encoded}*&max=12`)
        ]);
        if (cancelled) return;
        const synonyms = uniqueWords(synonymsRaw, 5);
        const nearWords = uniqueWords([...relatedRaw, ...triggerRaw, ...meansLikeRaw], 6)
          .filter(item => !synonyms.includes(item));
        const wordFamily = targetWord.length >= 4
          ? uniqueWords(familyRaw, 5)
            .filter(item => !item.includes(' ') && item.startsWith(targetWord.slice(0, Math.min(5, targetWord.length))))
          : [];

        setTooltipLexicalFallback(prev => ({
          ...prev,
          [targetWord]: { status: 'loaded', synonyms, nearWords, wordFamily }
        }));
      } catch (err) {
        if (cancelled) return;
        setTooltipLexicalFallback(prev => ({
          ...prev,
          [targetWord]: { status: 'error', synonyms: [], nearWords: [], wordFamily: [] }
        }));
      }
    })();

    return () => {
      cancelled = true;
    };
    // tooltipLexicalFallback is intentionally omitted: adding it cancels the in-flight fallback request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTooltipWord, tooltipDetails?.rawDetails, wordObj?.word, wordObj?.meaning]);

  const handleSpeak = (text) => {
    speakEnglish(text);
  };

  const handleRegenerateImage = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!wordObj || isRegenerating) return;
    setRegenCount(prev => prev + 1);
    setIsRegenerating(true);
    try {
      const parsedMeaning = parseMeaningField(wordObj.meaning) || {};
      const savedImages = Array.isArray(parsedMeaning.savedSceneImages) ? parsedMeaning.savedSceneImages : [];
      const exclude = [wordObj.videoUrl, activeReviewImageUrl, ...savedImages].filter(Boolean);
      
      let searchPrompt = wordObj.word;
      if (richCardData && richCardData.imagePrompts && richCardData.imagePrompts[0]) {
        searchPrompt = richCardData.imagePrompts[0];
      }
      
      const res = await fetchVocabImage(searchPrompt, 'photo', exclude);
      if (res && res.url) {
        const updatedMeaning = {
          ...parsedMeaning,
          savedSceneImages: [res.url, ...savedImages.filter(url => url && url !== res.url)].slice(0, 6)
        };
        const updatedMeaningStr = JSON.stringify(updatedMeaning);

        setActiveReviewImageUrl(res.url);
        setSessionQueue(prev => prev.map(w => w.id === wordObj.id ? { 
          ...w, 
          videoUrl: res.url,
          meaning: updatedMeaningStr
        } : w));
        try {
          await updateWordProperties(wordObj.id, { 
            videoUrl: res.url,
            meaning: updatedMeaningStr
          });
        } catch (syncErr) {
          console.warn('Image changed locally, but syncing the new image failed:', syncErr);
        }
      } else {
        showToast('ไม่พบรูปภาพอื่นเพิ่มเติมสำหรับคำนี้ครับ');
      }
    } catch (err) {
      console.error(err);
      showToast('เกิดข้อผิดพลาดในการดึงรูปภาพใหม่');
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleCustomKeywordSearch = async (customKeyword) => {
    if (!customKeyword.trim() || !wordObj) return;
    setIsRegenerating(true);
    try {
      const result = await fetchVocabImage(customKeyword.trim(), 'photo');
      if (result && result.url) {
        try {
          await new Promise((resolve) => {
            const img = new Image();
            img.src = result.url;
            img.onload = resolve;
            img.onerror = resolve;
            setTimeout(resolve, 6000);
          });
        } catch (e) {}

        let parsedMeaning = parseMeaningField(wordObj.meaning);
        if (!parsedMeaning.savedSceneImages) {
          parsedMeaning.savedSceneImages = [];
        }
        parsedMeaning.savedSceneImages[0] = result.url;
        const updatedMeaningStr = JSON.stringify(parsedMeaning);

        setSessionQueue(prev => prev.map(w => w.id === wordObj.id ? { 
          ...w, 
          videoUrl: result.url,
          meaning: updatedMeaningStr,
          isImageSaved: true 
        } : w));
        
        updateWordProperties(wordObj.id, { 
          videoUrl: result.url, 
          meaning: updatedMeaningStr,
          isImageSaved: true
        });
        
        setRegenCount(0); 
      } else {
        showToast('ไม่พบรูปภาพสำหรับคีย์เวิร์ดนี้ครับ');
      }
    } catch (err) {
      console.error(err);
      showToast('เกิดข้อผิดพลาดในการดึงรูปภาพ');
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleCustomImageUpload = async (file) => {
    if (!file || !wordObj) return;
    setIsRegenerating(true);
    try {
      let url = URL.createObjectURL(file);
      
      if (uploadUserCardImage) {
        const uploadedUrl = await uploadUserCardImage(file, wordObj.id);
        if (uploadedUrl) {
          url = uploadedUrl;
        }
      }
      
      let parsedMeaning = parseMeaningField(wordObj.meaning);
      if (!parsedMeaning.savedSceneImages) {
        parsedMeaning.savedSceneImages = [];
      }
      parsedMeaning.savedSceneImages[0] = url;
      const updatedMeaningStr = JSON.stringify(parsedMeaning);

      setSessionQueue(prev => prev.map(w => w.id === wordObj.id ? { 
        ...w, 
        videoUrl: url,
        meaning: updatedMeaningStr,
        isImageSaved: true
      } : w));
      
      updateWordProperties(wordObj.id, { 
        videoUrl: url,
        meaning: updatedMeaningStr,
        isImageSaved: true
      });

      if (updateUserCardOverride) {
        await updateUserCardOverride(wordObj.id, {
          custom_video_url: url
        });
      }
      
      setRegenCount(0);
    } catch (e) {
      console.error(e);
      showToast('เกิดข้อผิดพลาดในการอัปโหลดรูปภาพ');
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleToggleSaveImage = (e) => {
    e.stopPropagation();
    if (!wordObj) return;
    const nextSavedState = !wordObj.isImageSaved;

    let parsedMeaning = parseMeaningField(wordObj.meaning);
    
    if (!parsedMeaning.savedSceneImages) {
      parsedMeaning.savedSceneImages = [];
    }
    parsedMeaning.savedSceneImages[0] = wordObj.videoUrl;
    const updatedMeaningStr = JSON.stringify(parsedMeaning);

    setSessionQueue(prev => prev.map(w => w.id === wordObj.id ? { 
      ...w, 
      isImageSaved: nextSavedState,
      meaning: updatedMeaningStr
    } : w));
    updateWordProperties(wordObj.id, { 
      isImageSaved: nextSavedState,
      meaning: updatedMeaningStr
    });
  };


  const getCategoryCount = (cat) => vocab.filter(w => getCategory(w) === cat && w.srsLevel !== 'Mastered').length;
  const getSrsCount = (level) => {
    if (level === 'Easy') {
      return vocab.filter(w => (w.srsLevel === 'Easy' || w.srsLevel === 'Super Easy') && w.srsLevel !== 'Mastered').length;
    }
    return vocab.filter(w => w.srsLevel === level && w.srsLevel !== 'Mastered').length;
  };
  const getSrsDueCount = (level) => {
    if (level === 'Easy') {
      return vocab.filter(w => (w.srsLevel === 'Easy' || w.srsLevel === 'Super Easy') && w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date()).length;
    }
    return vocab.filter(w => w.srsLevel === level && w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date()).length;
  };

  const handleStartWithNewWords = async () => {
    if (isLoadingNewWords) return;
    setIsLoadingNewWords(true);
    setAddedProgress(0);
    
    let current = 0;
    let actualLoadedCount = 0;
    let apiResult = null;
    let apiCompleted = false;
    let finished = false;
    let interval = null;

    const onWordAdded = (count) => {
      actualLoadedCount = count;
    };

    // Start count-up animation check interval
    interval = setInterval(() => {
      if (current < actualLoadedCount) {
        current += 1;
        setAddedProgress(current);
      }
      
      if (apiCompleted && current >= actualLoadedCount) {
        completeProcess();
      }
    }, 180); // Keep the counter responsive without creating a long staged wait.

    const completeProcess = () => {
      if (finished) return;
      finished = true;
      if (interval) clearInterval(interval);
      setAddedProgress(null);
      if (apiResult && apiResult.success) {
        setUnlockedWords(apiResult.addedWords || []);
        setIsCustomSession(true);
      } else {
        showToast((apiResult && apiResult.error) || 'ไม่มีคำใหม่ให้อิมพอร์ตแล้ว');
      }
      setIsLoadingNewWords(false);
    };

    try {
      const res = await addNewCurriculumWords(activeCurriculum, 5, onWordAdded, { previewOnly: true });
      apiResult = res;
      apiCompleted = true;
      actualLoadedCount = res.success ? (res.addedWords?.length || 0) : 0;
      if (actualLoadedCount === 0) completeProcess();
    } catch (err) {
      console.error(err);
      apiResult = { success: false, error: 'เกิดข้อผิดพลาดในการโหลดคำใหม่' };
      apiCompleted = true;
      completeProcess();
    }
  };

  const loadTooltipWord = async (cleaned) => {
    const lookupCandidates = getWordLookupCandidates(cleaned);
    const local = vocab.find(v => v && v.word && lookupCandidates.includes(v.word.toLowerCase()));
    if (local) {
      let parsed = null;
      try {
        parsed = typeof local.meaning === 'string' ? JSON.parse(local.meaning) : local.meaning;
      } catch (e) {}

      const details = {
        definition: parsed?.englishExplanation?.definition || parsed?.meaning || 'No definition available',
        translation: parsed?.thaiTranslation?.word || parsed?.translation || 'No Thai translation available',
        pos: local.pos || parsed?.pos || 'n.',
        alreadyInDeck: true,
        rawDetails: parsed
      };
      setTooltipStack(prev => prev.map((item, idx) =>
        idx === prev.length - 1 && item.word === cleaned ? { ...item, loading: false, details } : item
      ));
      return;
    }

    try {
      const details = await getAiWordRichDetails(lookupCandidates[0] || cleaned);
      const detailsObj = details && !details.error
        ? {
            definition: details.englishExplanation?.definition || details.definition || 'No definition available',
            translation: details.thaiTranslation?.word || details.translation || (details._fallback ? 'Thai translation is unavailable right now.' : 'No Thai translation available'),
            pos: details.pos || 'word',
            alreadyInDeck: false,
            rawDetails: details
          }
        : {
            definition: 'We could not look up this word right now.',
            translation: 'Please check your connection and try again.',
            pos: '',
            alreadyInDeck: false,
            rawDetails: null,
            lookupFailed: true
          };
      setTooltipStack(prev => prev.map((item, idx) =>
        idx === prev.length - 1 && item.word === cleaned ? { ...item, loading: false, details: detailsObj } : item
      ));
    } catch (err) {
      console.error(err);
      setTooltipStack(prev => prev.map((item, idx) =>
        idx === prev.length - 1 && item.word === cleaned
          ? {
              ...item,
              loading: false,
              details: {
                definition: 'We could not look up this word right now.',
                translation: 'Please check your connection and try again.',
                pos: '',
                alreadyInDeck: false,
                rawDetails: null,
                lookupFailed: true
              }
            }
          : item
      ));
    }
  };

  const retryTooltipLookup = () => {
    if (!activeTooltipWord || isSearchingTooltipWord) return;
    setTooltipStack(prev => prev.map((item, idx) =>
      idx === prev.length - 1 ? { ...item, loading: true, details: null } : item
    ));
    void loadTooltipWord(activeTooltipWord);
  };

  const handleWordClick = (word) => {
    const cleaned = word.replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, "").trim().toLowerCase();
    if (!cleaned) return;

    window.dispatchEvent(new CustomEvent('tutorial-tooltip-opened', { detail: { word: cleaned } }));

    if (tooltipStack.length > 0 && tooltipStack[tooltipStack.length - 1].word === cleaned) {
      return;
    }

    setTooltipStack(prev => [...prev, { word: cleaned, loading: true, details: null }]);
    void loadTooltipWord(cleaned);
  };
  const handleAddWordFromTooltip = async () => {
    if (!activeTooltipWord || !tooltipDetails || !tooltipDetails.rawDetails) return;
    setIsAddingTooltipWord(true);
    try {
      const richData = {
        ...tooltipDetails.rawDetails,
        curriculum: activeCurriculum || 'Self-Study only'
      };
      const res = await addWordToDeck(activeTooltipWord, richData);
      if (res.success || res.error?.includes('already exists')) {
        window.dispatchEvent(new Event('tutorial-tooltip-saved'));
        setTooltipStack(prev => prev.map((item, idx) => 
          idx === prev.length - 1 && item.word === activeTooltipWord 
            ? { ...item, details: { ...item.details, alreadyInDeck: true } }
            : item
        ));
        // Auto-close the dictionary modal after brief display so SRS buttons become visible
        setTimeout(() => {
          setTooltipStack([]);
        }, 800);
      } else {
        showToast(res.error || 'Failed to add word to deck');
      }
    } catch (err) {
      console.error(err);
      showToast('เกิดข้อผิดพลาดในการเพิ่มคำศัพท์');
    } finally {
      setIsAddingTooltipWord(false);
    }
  };

  const handleCloseUnlockedWords = async (shouldStartStudy) => {
    if (savingUnlockAction) return;
    setSavingUnlockAction(shouldStartStudy ? 'study' : 'close');

    try {
      const selectedPreviews = unlockedWords.filter(word => selectedUnlockIds[word.id] !== false);
      const savedWords = [];

      // Close and Start Study both save only checked previews. Start Study also opens that saved queue.
      for (const preview of selectedPreviews) {
        const richData = parseMeaningField(preview.meaning) || {};
        richData.curriculum = preview.curriculum || activeCurriculum || 'Self-Study only';
        if (preview.videoUrl && !richData.savedSceneImages?.[0]) {
          richData.savedSceneImages = [preview.videoUrl, ...(richData.savedSceneImages || []).slice(1)];
        }
        const result = await addWordToDeck(preview.word, richData);
        if (result.success && result.card) savedWords.push(result.card);
      }

      setUnlockedWords([]);
      setSelectedUnlockIds({});
      setFlippedUnlockIds({});

      if (shouldStartStudy && savedWords.length > 0) {
        setSessionQueue(savedWords);
        setIsStudying(true);
        setIsCustomSession(true);
        setRevealStep(0);
      } else {
        setSessionQueue([]);
        setIsStudying(false);
        setIsCustomSession(false);
      }
    } catch (error) {
      console.error('Failed to save selected unlocked words:', error);
      showToast('Could not save the selected words. Please try again.');
    } finally {
      setSavingUnlockAction(null);
    }
  };
  const handleAddInterestingWords = async () => {
    const unadded = interestingWords.filter(
      item => !rawVocab.some(v => v?.word?.toLowerCase() === item.word.toLowerCase())
    );
    let count = 0;
    for (const card of unadded) {
      if (selectedInterestingWords[card.word] === false) continue;
      const richData = parseMeaningField(card.meaning);
      if (!richData || Object.keys(richData).length === 0) continue;
      if (card.videoUrl && !richData.savedSceneImages?.[0]) {
        richData.savedSceneImages = [card.videoUrl, ...(richData.savedSceneImages || []).slice(1)];
      }
      await addWordToDeck(card.word, richData);
      count += 1;
    }
    setShowInterestingModal(false);
    if (count > 0) {
      showToast(`Added ${count} new words to your deck!`);
      setIsInitialized(false);
    }
  };
  const buildCollectionPreview = async (colName) => {
    const config = DISCOVERY_COLLECTIONS.find(item => item.name === colName);
    const { data, error } = await supabase
      .from('curriculum_words')
      .select('word, pos, cefr_level')
      .eq('curriculum_name', colName);
    const sourceWords = !error && data?.length
      ? data
      : (config?.fallbackWords || []).map(word => ({ word, pos: 'word', cefr_level: 'B1' }));
    const existingWords = new Set(rawVocab.filter(Boolean).map(item => item.word?.toLowerCase().trim()).filter(Boolean));
    const candidates = shuffleItems(sourceWords)
      .filter(item => item?.word && !existingWords.has(item.word.toLowerCase().trim()))
      .slice(0, 5);

    const cards = [];
    for (const item of candidates) {
      const details = await getAiWordRichDetails(item.word);
      if (!details || details.error) continue;
      cards.push({
        word: item.word.toLowerCase().trim(),
        pos: details.pos || item.pos || 'word',
        cefrLevel: details.cefrLevel || item.cefr_level || 'B1',
        meaning: JSON.stringify({ ...details, curriculum: colName })
      });
    }
    return cards;
  };

  const warmCollectionPreview = async (colName) => {
    const cached = collectionPrefetchRef.current.get(colName);
    if (cached?.length) return cached;
    if (collectionPrefetchingRef.current.has(colName)) return [];

    collectionPrefetchingRef.current.add(colName);
    try {
      const cards = await buildCollectionPreview(colName);
      if (cards.length) collectionPrefetchRef.current.set(colName, cards);
      return cards;
    } finally {
      collectionPrefetchingRef.current.delete(colName);
    }
  };

  const handleSelectCollection = async (colName) => {
    if (isCollectionLoading) return;
    setIsCollectionLoading(true);
    setSelectedCollection(colName);
    try {
      const existingWords = new Set(rawVocab.filter(Boolean).map(item => item.word?.toLowerCase().trim()).filter(Boolean));
      let cards = (collectionPrefetchRef.current.get(colName) || [])
        .filter(card => !existingWords.has(card.word.toLowerCase().trim()));

      // This is normally already warm; retain a graceful fallback for a new session.
      if (!cards.length) cards = await warmCollectionPreview(colName);
      cards = cards.filter(card => !existingWords.has(card.word.toLowerCase().trim()));
      if (!cards.length) {
        showToast(`You have already imported all words from "${colName}"!`);
        return;
      }

      const defaultSelected = {};
      cards.forEach(card => { defaultSelected[card.word] = true; });
      collectionPrefetchRef.current.delete(colName);
      setActiveCollectionWords(cards);
      setSelectedCollectionWords(defaultSelected);
      setFlippedCollectionWords({});
      setShowCollectionChoice(false);
      setShowCollectionImport(true);
    } catch (error) {
      console.error('Could not load collection:', error);
      showToast('Fresh words could not be loaded. Please try again.');
    } finally {
      setIsCollectionLoading(false);
    }
  };
  const handleAddCollectionWords = async () => {
    if (!selectedCollection) return;
    const unadded = activeCollectionWords.filter(w => !rawVocab.some(v => v && v.word && v.word.toLowerCase() === w.word.toLowerCase()));
    let count = 0;
    for (const w of unadded) {
      if (selectedCollectionWords[w.word] !== false) {
        const richData = { ...JSON.parse(w.meaning), curriculum: selectedCollection };
        const result = await addWordToDeck(w.word, richData);
        if (result.success) count += 1;
      }
    }
    setShowCollectionImport(false);
    setSelectedCollection(null);
    setActiveCollectionWords([]);
    if (count > 0) {
      showToast(`Added ${count} new words to your deck!`);
      setIsInitialized(false);
    }
  };

  const handleStartReviewFromCat = (cat) => {
    let list = [];
    if (cat === 'All') {
      list = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
    } else if (cat === 'Easy & Mastered') {
      list = vocab.filter(w => (w.srsLevel === 'Easy' || w.srsLevel === 'Super Easy') && w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
    } else {
      list = vocab.filter(w => w.srsLevel === cat && w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
    }

    if (list.length === 0) {
      showToast(`ไม่มีคำศัพท์ในกลุ่มนี้ให้ทบทวนครับ`);
      return;
    }
    setSessionQueue(list);
    setIsStudying(true);
    setIsCustomSession(false);
    setRevealStep(0);
  };

  const handleCustomReview = (filterType, value) => {
    let list = [];
    if (filterType === 'srs') {
      list = vocab.filter(w => {
        if (value === 'Easy') {
          return w.srsLevel === 'Easy' || w.srsLevel === 'Super Easy';
        }
        return w.srsLevel === value;
      });
    } else if (filterType === 'category') {
      list = vocab.filter(w => getCategory(w) === value);
    }
    
    if (list.length === 0) {
      alert(`ไม่มีคำศัพท์ในกลุ่มนี้ให้ทบทวนครับ`);
      return;
    }
    
    setSessionQueue(list);
    setIsStudying(true);
    setIsCustomSession(true);
  };
  // revealStep: 0 = Front/Question, 1 = Back/Answer
  const [revealStep, setRevealStep] = useState(0);
  const [exitDirection, setExitDirection] = useState(0);
  const [selectedStatus, setSelectedStatus] = useState(null);
  const [statusSearchQuery, setStatusSearchQuery] = useState('');

  const revealTimeRef = useRef(null);
  const cardShowTimeRef = useRef(null);

  useEffect(() => {
    if (revealStep === 1) {
      revealTimeRef.current = performance.now();
    }
  }, [revealStep]);

  useEffect(() => {
    if (wordObj && revealStep === 0) {
      cardShowTimeRef.current = performance.now();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- This effect has an intentionally controlled lifecycle.
  }, [wordObj?.id, revealStep]);

  const scrollContainerRef = useRef(null);
  const isProgrammaticScrolling = false; // kept for inline handler guard (no-op)

  useEffect(() => {
    if (revealStep === 4 && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [revealStep]);


  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-12, 12]);
  
  // Glowing color overlays for 4 directions
  const overlayRed = useTransform(x, [-50, -150], [0, 0.45]);    // Left (Again)
  const overlayBlue = useTransform(x, [50, 150], [0, 0.45]);       // Right (Easy)
  const overlayGreen = useTransform(y, [-50, -150], [0, 0.45]);   // Up (Good/Normal)
  const overlayOrange = useTransform(y, [50, 150], [0, 0.45]);     // Down (Hard)

  // Stamp opacities for 4 directions
  const stampAgainOpacity = useTransform(x, [-50, -130], [0, 1]);
  const stampEasyOpacity = useTransform(x, [50, 130], [0, 1]);
  const stampGoodOpacity = useTransform(y, [-50, -130], [0, 1]);
  const stampHardOpacity = useTransform(y, [50, 130], [0, 1]);

  // Keep the dashboard queue current when LINE or another tab adds a due card.
  useEffect(() => {
    const isTutorialActive = localStorage.getItem('memeng_tutorial_done') !== 'true' && localStorage.getItem('memeng_tutorial_started') === 'true';
    if (isTutorialActive) {
      const mockCard = {
        id: 'tutorial-mock-hello',
        word: 'hello',
        pos: 'interjection',
        cefrLevel: 'A1',
        meaning: JSON.stringify({
          word: 'hello',
          pos: 'interjection',
          cefrLevel: 'A1',
          _provider: 'Offline Tutorial Mock',
          englishExplanation: {
            definition: 'Used as a greeting or to begin a telephone conversation.',
            phrase: 'Hello! How are you doing today?',
            phraseMeaning: 'สวัสดี! วันนี้คุณเป็นอย่างไรบ้าง?'
          },
          thaiTranslation: {
            word: 'สวัสดี',
            phrase: 'สวัสดี! วันนี้คุณเป็นอย่างไรบ้าง?'
          },
          scenes: [
            {
              situation: 'A warm greeting between friends meeting at a cafe',
              thaiDescription: 'เพื่อนทักทายกันอย่างอบอุ่นที่ร้านกาแฟ'
            },
            {
              situation: 'Greeting someone on a phone call politely',
              thaiDescription: 'การทักทายใครบางคนทางโทรศัพท์อย่างสุภาพ'
            }
          ],
          imagePrompts: [
            'A warm greeting between friends meeting at a cafe',
            'Greeting someone on a phone call politely'
          ],
          validation: {
            isInvalid: false,
            suggestion: null
          }
        }),
        videoUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=500&auto=format&fit=crop',
        isImageSaved: true,
        srsLevel: 'Learning',
        nextReviewDate: new Date().toISOString()
      };
      setSessionQueue([mockCard]);
      setIsStudying(true);
      setIsInitialized(true);
      return;
    }

    if (!loading && !isInitialized) {
      const due = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
      setSessionQueue(due);
      setIsInitialized(true);
    } else if (!loading && !isStudying && !isCustomSession) {
      const due = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
      setSessionQueue(previousQueue => {
        const previousIds = previousQueue.map(card => card.id).sort().join('|');
        const dueIds = due.map(card => card.id).sort().join('|');
        return previousIds === dueIds ? previousQueue : due;
      });
    }
  }, [vocab, loading, isInitialized, isStudying, isCustomSession]);

  // Listeners for custom study session exits, tutorial step syncs, and resets
  useEffect(() => {
    const handleExitSession = () => {
      const due = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
      setSessionQueue(due);
      setIsStudying(false);
      setIsCustomSession(false);
      try {
        localStorage.removeItem('memeng_is_studying');
      } catch (err) {}
    };

    const handleStepChanged = (e) => {
      const step = e.detail?.step;
      const isTutorialActive = localStorage.getItem('memeng_tutorial_done') !== 'true' && localStorage.getItem('memeng_tutorial_started') === 'true';

      if (isTutorialActive) {
        setSessionQueue(prev => {
          if (!prev.some(c => c.id === 'tutorial-mock-hello')) {
            return [{
              id: 'tutorial-mock-hello',
              word: 'hello',
              pos: 'interjection',
              cefrLevel: 'A1',
              meaning: JSON.stringify({
                word: 'hello',
                pos: 'interjection',
                cefrLevel: 'A1',
                _provider: 'Offline Tutorial Mock',
                englishExplanation: {
                  definition: 'Used as a greeting or to begin a telephone conversation.',
                  phrase: 'Hello! How are you doing today?',
                  phraseMeaning: 'สวัสดี! วันนี้คุณเป็นอย่างไรบ้าง?'
                },
                thaiTranslation: {
                  word: 'สวัสดี',
                  phrase: 'สวัสดี! วันนี้คุณเป็นอย่างไรบ้าง?'
                },
                scenes: [
                  {
                    situation: 'A warm greeting between friends meeting at a cafe',
                    thaiDescription: 'เพื่อนทักทายกันอย่างอบอุ่นที่ร้านกาแฟ'
                  },
                  {
                    situation: 'Greeting someone on a phone call politely',
                    thaiDescription: 'การทักทายใครบางคนทางโทรศัพท์อย่างสุภาพ'
                  }
                ],
                imagePrompts: [
                  'A warm greeting between friends meeting at a cafe',
                  'Greeting someone on a phone call politely'
                ],
                validation: {
                  isInvalid: false,
                  suggestion: null
                }
              }),
              videoUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=500&auto=format&fit=crop',
              isImageSaved: true,
              srsLevel: 'Learning',
              nextReviewDate: new Date().toISOString()
            }];
          }
          return prev;
        });
        setIsStudying(true);
      }

      // Sync reveal steps with current step in TUTORIAL_STEPS:
      // Index 5: Flashcard Deck -> revealStep = 0 (unrevealed)
      // Index 6: Reveal English word -> revealStep = 1
      // Index 7-11: Context, dictionary, speaker, add, swipe demo, SRS Buttons -> revealStep = 3 (fully revealed)
      setTutorialStep(step);
      if (step === 5) {
        setRevealStep(0);
        setExitDirection(null);
      } else if (step === 6) {
        setRevealStep(1);
        setExitDirection(null);
      } else if (step >= 7 && step <= 11) {
        setRevealStep(3);
        // For step 10 (Swipe Demo): force reset the card so it's visible for the wobble animation
        if (step === 10) {
          setExitDirection(null);
          x.set(0);
          y.set(0);
          // Ensure mock card is in queue and visible
          setSessionQueue(prev => {
            const mockCard = {
              id: 'tutorial-mock-hello',
              word: 'hello',
              pos: 'interjection',
              cefrLevel: 'A1',
              meaning: JSON.stringify({
                word: 'hello',
                pos: 'interjection',
                cefrLevel: 'A1',
                _provider: 'Offline Tutorial Mock',
                englishExplanation: {
                  definition: 'Used as a greeting or to begin a telephone conversation.',
                  phrase: 'Hello! How are you doing today?',
                  phraseMeaning: 'สวัสดี! วันนี้คุณเป็นอย่างไรบ้าง?'
                },
                thaiTranslation: { word: 'สวัสดี', phrase: 'สวัสดี! วันนี้คุณเป็นอย่างไรบ้าง?' },
                scenes: [{ situation: 'A warm greeting between friends meeting at a cafe', thaiDescription: 'เพื่อนทักทายกันอย่างอบอุ่นที่ร้านกาแฟ' }],
                imagePrompts: ['A warm greeting between friends meeting at a cafe'],
                validation: { isInvalid: false, suggestion: null }
              }),
              videoUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=500&auto=format&fit=crop',
              isImageSaved: true,
              srsLevel: 'Learning',
              nextReviewDate: new Date().toISOString()
            };
            if (prev.some(c => c.id === 'tutorial-mock-hello')) return prev;
            return [mockCard];
          });
          setIsStudying(true);
        }
      }
    };

    const handleResetEvent = () => {
      setRevealStep(0);
      const isDone = localStorage.getItem('memeng_tutorial_done') === 'true';
      if (isDone) {
        const due = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
        setSessionQueue(due);
        setIsStudying(false);
      }
    };

    window.addEventListener('exit-study-session', handleExitSession);
    window.addEventListener('tutorial-step-changed', handleStepChanged);
    window.addEventListener('tutorial-reset', handleResetEvent);
    return () => {
      window.removeEventListener('exit-study-session', handleExitSession);
      window.removeEventListener('tutorial-step-changed', handleStepChanged);
      window.removeEventListener('tutorial-reset', handleResetEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- This effect has an intentionally controlled lifecycle.
  }, [vocab]);

  // Self-correcting mock card purge on mount/update if tutorial is finished
  useEffect(() => {
    const isDone = localStorage.getItem('memeng_tutorial_done') === 'true';
    if (isDone) {
      const hasMock = sessionQueue.some(c => c.id === 'tutorial-mock-hello');
      if (hasMock) {
        const due = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
        setSessionQueue(due);
        setIsStudying(false);
      }
    }
  }, [vocab, sessionQueue]);
  
  // Show a fresh daily discovery set from the shared dictionary.
  useEffect(() => {
    if (loading) return undefined;
    if (localStorage.getItem('memeng_tutorial_done') !== 'true') return undefined;

    const todayStr = new Date().toISOString().split('T')[0];
    if (localStorage.getItem('memeng_last_interesting_seen_date') === todayStr) return undefined;

    let cancelled = false;
    const getRecentWords = () => {
      try {
        const saved = JSON.parse(localStorage.getItem('memeng_interesting_word_history') || '[]');
        return Array.isArray(saved) ? saved.filter(Boolean).map(word => String(word).toLowerCase()) : [];
      } catch (error) {
        return [];
      }
    };

    const loadInterestingWords = async () => {
      const deckWords = rawVocab
        .map(item => item?.word?.toLowerCase().trim())
        .filter(Boolean);
      const excludeWords = [...new Set([...deckWords, ...getRecentWords()])];
      const { data, error } = await supabase.rpc('get_random_interesting_words', {
        p_exclude_words: excludeWords,
        p_limit: 3
      });

      const fromDatabase = error ? [] : (data || []).map(row => {
        const richData = row.rich_data || parseMeaningField(row.meaning);
        if (!row.word || !richData || Object.keys(richData).length === 0) return null;
        const savedImages = Array.isArray(richData.savedSceneImages) ? richData.savedSceneImages : [];
        return {
          word: row.word,
          pos: row.pos || richData.pos || 'word',
          cefrLevel: row.cefr_level || richData.cefrLevel || 'B1',
          meaning: JSON.stringify(richData),
          videoUrl: savedImages[0] || ''
        };
      }).filter(Boolean);

      // Keep the feature useful during a temporary backend outage, but shuffle
      // the local reserve and never repeat words that were just shown.
      const seen = new Set([...excludeWords, ...fromDatabase.map(card => card.word.toLowerCase())]);
      const reserve = shuffleItems(TODAY_INTERESTING_WORDS)
        .filter(card => !seen.has(card.word.toLowerCase()))
        .slice(0, Math.max(0, 3 - fromDatabase.length));
      const cards = [...fromDatabase, ...reserve].slice(0, 3);

      if (cancelled || cards.length === 0) return;
      const selected = Object.fromEntries(cards.map(card => [card.word, true]));
      const history = [...cards.map(card => card.word.toLowerCase()), ...getRecentWords()];
      localStorage.setItem('memeng_interesting_word_history', JSON.stringify([...new Set(history)].slice(0, 30)));
      localStorage.setItem('memeng_last_interesting_seen_date', todayStr);
      setInterestingWords(cards);
      setSelectedInterestingWords(selected);
      setFlippedInterestingWords({});
      setShowInterestingModal(true);
    };

    void loadInterestingWords();
    return () => {
      cancelled = true;
    };
  }, [loading, rawVocab]);
  // Prepare a private buffer of new cards while the learner is using the app.
  useEffect(() => {
    if (loading) return undefined;
    const timer = window.setTimeout(() => {
      void warmCurriculumBuffer(activeCurriculum, 15);
    }, 1800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Buffering is intentionally refreshed after deck changes.
  }, [activeCurriculum, loading, rawVocab.length]);

  // Warm the three discovery choices while Flashcards is open, before a prompt is due.
  useEffect(() => {
    if (loading || localStorage.getItem('memeng_tutorial_running') === 'true') return undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        for (const collection of shuffleItems(DISCOVERY_COLLECTIONS)) {
          if (cancelled) return;
          await warmCollectionPreview(collection.name);
        }
      })();
    }, 3200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- This is intentionally refreshed only when the deck changes.
  }, [loading, rawVocab.length]);

  // Count only active, visible study time. A fresh random collection appears
  // after fifteen minutes, once the current review queue is finished.
  useEffect(() => {
    if (loading || !isStudying || localStorage.getItem('memeng_tutorial_running') === 'true') return undefined;
    let lastTickAt = Date.now();
    const recordStudyTime = () => {
      const now = Date.now();
      if (document.visibilityState === 'visible') {
        collectionActiveMsRef.current += now - lastTickAt;
        if (collectionActiveMsRef.current >= DISCOVERY_PROMPT_INTERVAL_MS) collectionPromptDueRef.current = true;
        saveDiscoveryActiveMs(collectionActiveMsRef.current);
      }
      lastTickAt = now;
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') recordStudyTime();
      lastTickAt = Date.now();
    };
    const intervalId = window.setInterval(recordStudyTime, 15000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      recordStudyTime();
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isStudying, loading]);

  useEffect(() => {
    if (loading || localStorage.getItem('memeng_tutorial_running') === 'true') return;
    const dueCountLocal = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date()).length;
    if (isStudying || dueCountLocal > 0) return;
    if (collectionPromptDueRef.current && !showCollectionChoice && !showCollectionImport) {
      collectionPromptDueRef.current = false;
      collectionActiveMsRef.current = 0;
      saveDiscoveryActiveMs(0);
      setCollectionCategories(shuffleItems(DISCOVERY_COLLECTIONS));
      setShowCollectionChoice(true);
    }
  }, [vocab, isStudying, loading, showCollectionChoice, showCollectionImport]);
  
  let richCardData = wordObj ? parseMeaningField(wordObj.meaning) : null;

  const sentenceText = richCardData?.scenes?.[0]?.dialogue || '';
  const projections = wordObj ? getProjectedIntervals(wordObj) : { again: '10m', hard: '1d', normal: '3d', easy: '6d' };

  useEffect(() => {
    setRegenCount(0);
  }, [wordObj?.id]);

  useEffect(() => {
    if (!wordObj) {
      setActiveReviewImageUrl('');
      return;
    }
    
    let parsedMeaning = parseMeaningField(wordObj.meaning);

    if (wordObj.isImageSaved && wordObj.videoUrl) {
      setActiveReviewImageUrl(wordObj.videoUrl);
    } else if (parsedMeaning && parsedMeaning.savedSceneImages && parsedMeaning.savedSceneImages.length > 0) {
      const randomIdx = Math.floor(Math.random() * parsedMeaning.savedSceneImages.length);
      setActiveReviewImageUrl(parsedMeaning.savedSceneImages[randomIdx]);
    } else {
      setActiveReviewImageUrl(wordObj.videoUrl || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- This effect has an intentionally controlled lifecycle.
  }, [wordObj?.id, wordObj?.isImageSaved, wordObj?.videoUrl]);

  const getStatusWords = () => {
    if (!selectedStatus) return [];
    let list = [];
    if (selectedStatus === 'Total') {
      list = vocab;
    } else if (selectedStatus === 'Due') {
      list = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date());
    } else if (selectedStatus === 'Easy') {
      list = vocab.filter(w => w.srsLevel === 'Easy' || w.srsLevel === 'Super Easy');
    } else {
      list = vocab.filter(w => w.srsLevel === selectedStatus);
    }

    if (statusSearchQuery.trim()) {
      const q = statusSearchQuery.toLowerCase();
      list = list.filter(w => 
        (w.word && w.word.toLowerCase().includes(q)) || 
        (w.meaning && (typeof w.meaning === 'string' ? w.meaning.toLowerCase().includes(q) : JSON.stringify(w.meaning).toLowerCase().includes(q)))
      );
    }
    return list;
  };

  const statusWords = getStatusWords();
  const getModalColor = () => {
    const colors = {
      'Learning': '#cbd5e1',
      'Hard': '#ef4444',
      'Normal': '#10b981',
      'Easy': '#3b82f6',
      'Mastered': '#eab308',
      'Total': '#ffffff',
      'Due': '#f43f5e'
    };
    return colors[selectedStatus] || '#cbd5e1';
  };
  const renderDropdownMenu = () => {
    const srsStages = [
      { id: 'Learning', label: 'Learn', color: '#cbd5e1', count: getSrsDueCount('Learning') },
      { id: 'Easy', label: 'Easy', color: '#3b82f6', count: getSrsDueCount('Easy') },
      { id: 'Normal', label: 'Normal', color: '#10b981', count: getSrsDueCount('Normal') },
      { id: 'Hard', label: 'Hard', color: '#ef4444', count: getSrsDueCount('Hard') }
    ];

    const activeStages = srsStages.filter(stage => stage.count > 0);

    return (
      <motion.div
        initial={{ opacity: 0, height: 0, scale: 0.98 }}
        animate={{ opacity: 1, height: 'auto', scale: 1 }}
        exit={{ opacity: 0, height: 0, scale: 0.98 }}
        transition={{ duration: 0.25, ease: 'easeInOut' }}
        style={{
          marginTop: '0.6rem',
          width: '100%',
          maxWidth: '340px',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.4rem',
          overflow: 'hidden'
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.35rem', width: '100%' }}>
          {activeStages.map(stage => (
            <ReviewOptionButton
              key={stage.id}
              id={stage.id}
              label={stage.label}
              color={stage.color}
              onClick={() => handleCustomReview('srs', stage.id === 'Easy' ? 'Easy' : stage.id)}
            />
          ))}
          {activeCurriculum !== 'Self-Study only' && (
            <ReviewOptionButton
              id="newWords"
              label="+5"
              color="#a78bfa"
              disabled={isLoadingNewWords}
              isLoading={isLoadingNewWords}
              icon={Sparkles}
              onClick={handleStartWithNewWords}
            />
          )}
        </div>
      </motion.div>
    );
  };

  const renderConfirmModal = () => {
    if (!confirmModal.isOpen) return null;
    return createPortal((
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(8px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 2147483647, padding: '24px', boxSizing: 'border-box'
      }} onClick={() => setConfirmModal({ isOpen: false, message: '', onConfirm: null })}>
        <div style={{
          background: 'rgba(30, 30, 30, 0.9)', border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '20px', padding: '24px', width: 'min(320px, calc(100vw - 48px))', maxWidth: '320px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.5)', textAlign: 'center',
          backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)'
        }} onClick={(e) => e.stopPropagation()}>
          <h3 style={{ color: 'white', margin: '0 0 16px 0', fontSize: '1.1rem', fontWeight: 700 }}>
            Confirm Action
          </h3>
          <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.9rem', margin: '0 0 24px 0', lineHeight: 1.5 }}>
            {confirmModal.message}
          </p>
          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={() => setConfirmModal({ isOpen: false, message: '', onConfirm: null })}
              style={{
                flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid rgba(239, 68, 68, 0.2)',
                background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', fontWeight: 700,
                cursor: 'pointer', fontSize: '0.9rem'
              }}
            >
              No
            </button>
            <button
              onClick={() => {
                confirmModal.onConfirm();
                setConfirmModal({ isOpen: false, message: '', onConfirm: null });
              }}
              style={{
                flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid rgba(34, 197, 94, 0.2)',
                background: 'rgba(34, 197, 94, 0.15)', color: '#22c55e', fontWeight: 700,
                cursor: 'pointer', fontSize: '0.9rem'
              }}
            >
              Yes
            </button>
          </div>
        </div>
      </div>
    ), document.body);
  };


  const renderStatusModal = () => {
    const getWordSrsColor = (level) => {
      const colors = {
        'Learning': '#cbd5e1',
        'Hard': '#ef4444',
        'Normal': '#10b981',
        'Easy': '#3b82f6',
        'Super Easy': '#3b82f6',
        'Mastered': '#eab308'
      };
      return colors[level] || '#cbd5e1';
    };

    return (
      <AnimatePresence>
        {selectedStatus && (
          <>
            {/* Modal Overlay */}
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => {
                setSelectedStatus(null);
                setStatusSearchQuery('');
              }}
              style={{ position: 'absolute', inset: 0, background: lowGraphics ? '#08090b' : 'rgba(0,0,0,0.85)', zIndex: 11000, backdropFilter: lowGraphics ? 'none' : 'blur(8px)' }}
            />
            {/* Centered Modal Container */}
            <div style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 12000,
              pointerEvents: 'none'
            }}>
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }} 
                animate={{ scale: 1, opacity: 1 }} 
                exit={{ scale: 0.95, opacity: 0 }}
                transition={{ type: 'spring', damping: 26, stiffness: 320 }}
                style={{
                  pointerEvents: 'auto',
                  width: '90%', maxWidth: '440px', height: '80%', maxHeight: '85%',
                  background: 'radial-gradient(circle at 50% 0%, rgba(255, 255, 255, 0.09) 0%, rgba(10, 12, 17, 0.72) 100%)',
                  backdropFilter: lowGraphics ? 'none' : 'blur(30px) saturate(180%)',
                  WebkitBackdropFilter: 'blur(30px) saturate(180%)',
                  borderRadius: '24px', 
                  border: `1px solid rgba(255, 255, 255, 0.14)`, 
                  boxShadow: `0 25px 60px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 0 40px ${getModalColor()}15`,
                  display: 'flex', flexDirection: 'column', overflow: 'hidden'
                }}
              >
                {/* Header */}
                <div style={{ padding: '1.25rem 1.5rem 0.85rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                  <div>
                    <h2 style={{ margin: '0 0 0.15rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'white', fontSize: '1.35rem', fontWeight: 900 }}>
                       <span style={{ color: getModalColor() }}>{selectedStatus}</span> Cards
                    </h2>
                    <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Viewing {statusWords.length} words in this stage</p>
                  </div>
                  <button 
                    onClick={() => {
                      setSelectedStatus(null);
                      setStatusSearchQuery('');
                    }} 
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
                  >
                    <X size={22} />
                  </button>
                </div>

                {/* Inline Search Bar */}
                <div style={{ padding: '0 1.5rem 1rem 1.5rem', borderBottom: '1px solid rgba(255,255,255,0.05)', position: 'relative', flexShrink: 0 }}>
                  <Search size={16} color="var(--text-secondary)" style={{ position: 'absolute', left: '2.2rem', top: '50%', transform: 'translateY(-50%)' }} />
                  <input 
                    type="text" 
                    placeholder={`Search ${selectedStatus.toLowerCase()} cards...`}
                    value={statusSearchQuery}
                    onChange={(e) => setStatusSearchQuery(e.target.value)}
                    style={{
                      width: '100%', padding: '0.6rem 1rem 0.6rem 2.2rem', borderRadius: '12px',
                      background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)',
                      color: 'white', fontSize: '0.85rem', outline: 'none',
                      transition: 'all 0.2s'
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = getModalColor();
                      e.target.style.boxShadow = `0 0 10px ${getModalColor()}40`;
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                  {statusSearchQuery && (
                    <button 
                      onClick={() => setStatusSearchQuery('')} 
                      style={{ position: 'absolute', right: '2.2rem', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <div 
                  className="scrollable-content" 
                  onScroll={() => {
                    if (Object.keys(revealedCardIds).length > 0) {
                      setRevealedCardIds({});
                    }
                  }}
                  style={{ flex: 1, overflowY: 'auto', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}
                >
                  {statusWords.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      No cards found matching your query.
                    </div>
                  ) : (
                    statusWords.map((item, index) => {
                      let parsedMeaning = parseMeaningField(item.meaning);
                      const definition = parsedMeaning?.englishExplanation?.definition || item.meaning;
                      const thaiTranslation = parsedMeaning?.thaiTranslation?.word || '';

                      const isFlipped = !!revealedCardIds[item.id];
                      const srsColor = getWordSrsColor(item.srsLevel);

                      return (
                        <div key={`${item.id || item.word || 'card'}-interesting-${index}`} className="flip-card-container" style={{ height: 'auto', flexShrink: 0, transition: 'height 0.6s cubic-bezier(0.4, 0, 0.2, 1)', marginBottom: '1rem' }}>
                          <div 
                            className={`flip-card-inner ${isFlipped ? 'flipped' : ''}`}
                            style={{ position: 'relative', width: '100%', transition: 'transform 0.6s cubic-bezier(0.4, 0, 0.2, 1)', transformStyle: 'preserve-3d', transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
                            onClick={() => {
                              setRevealedCardIds(prev => ({
                                ...prev,
                                [item.id]: !prev[item.id]
                              }));
                            }}
                          >
                            
                            {/* FRONT SIDE (English Only) */}
                            <div 
                              className="glass-panel flip-card-front"
                              style={{
                                padding: '1.1rem',
                                borderLeft: `4px solid ${srsColor}`,
                                background: 'rgba(255, 255, 255, 0.02)',
                                borderTop: '1px solid rgba(255, 255, 255, 0.04)',
                                borderRight: '1px solid rgba(255, 255, 255, 0.04)',
                                borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
                                borderRadius: '16px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.85rem',
                                textAlign: 'left',
                                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)',
                                backdropFilter: lowGraphics ? 'none' : 'blur(10px)',
                                WebkitBackdropFilter: 'blur(10px)',
                                cursor: 'pointer',
                                userSelect: 'none',
                                position: isFlipped ? 'absolute' : 'relative',
                                inset: isFlipped ? 0 : 'auto',
                                visibility: isFlipped ? 'hidden' : 'visible',
                                pointerEvents: isFlipped ? 'none' : 'auto',
                                backfaceVisibility: 'hidden',
                                boxSizing: 'border-box',
                                overflow: 'hidden'
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'stretch', gap: '1rem', width: '100%' }}>
                                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '96px' }}>
                                  <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                                      <h3 style={{ margin: 0, fontSize: '1.25rem', color: 'white', fontWeight: 900, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                                        {item.word}
                                        <span style={{ fontSize: '0.62rem', background: 'rgba(255,255,255,0.08)', color: 'var(--text-secondary)', padding: '0.1rem 0.35rem', borderRadius: '4px', fontWeight: 600 }}>
                                          {shortenPos(item.pos)}
                                        </span>
                                      </h3>
                                    </div>

                                    {/* Definition */}
                                    <p style={{ 
                                      margin: 0, 
                                      fontSize: '0.78rem', 
                                      color: '#94a3b8', 
                                      lineHeight: '1.35',
                                      display: '-webkit-box',
                                      WebkitLineClamp: 2,
                                      WebkitBoxOrient: 'vertical',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis'
                                    }}>
                                      {definition}
                                    </p>
                                  </div>

                                  {/* Meta Row (Review, Speak, Delete) */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                                    <span style={{ 
                                      fontSize: '0.55rem', 
                                      padding: '0.2rem 0.45rem', 
                                      borderRadius: '6px', 
                                      background: 'rgba(255, 255, 255, 0.04)', 
                                      border: '1px solid rgba(255, 255, 255, 0.08)', 
                                      color: '#94a3b8', 
                                      fontWeight: 800 
                                    }}>
                                      {getNextReviewText(item.nextReviewDate)}
                                    </span>
                                    {item.srsLevel === 'Mastered' && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setConfirmModal({
                                            isOpen: true,
                                            message: `ต้องการดึงคำว่า "${item.word}" กลับเข้าสู่คิวเรียนปกติเพื่อทวนใหม่หรือไม่?`,
                                            onConfirm: () => {
                                              updateWordSrs(item.id, 'again');
                                            }
                                          });
                                        }}
                                        style={{
                                          background: 'transparent',
                                          border: 'none',
                                          color: 'rgba(16, 185, 129, 0.5)',
                                          cursor: 'pointer',
                                          padding: '4px',
                                          borderRadius: '6px',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          transition: 'color 0.2s, background 0.2s'
                                        }}
                                        onMouseEnter={(e) => {
                                          e.currentTarget.style.color = '#10b981';
                                          e.currentTarget.style.background = 'rgba(16, 185, 129, 0.08)';
                                        }}
                                        onMouseLeave={(e) => {
                                          e.currentTarget.style.color = 'rgba(16, 185, 129, 0.5)';
                                          e.currentTarget.style.background = 'transparent';
                                        }}
                                        title="Move back to review queue"
                                      >
                                        <RotateCcw size={13} />
                                      </button>
                                    )}
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        speakText(item.word);
                                      }}
                                      style={{
                                        background: 'transparent',
                                        border: 'none',
                                        color: 'rgba(255, 255, 255, 0.45)',
                                        cursor: 'pointer',
                                        padding: '4px',
                                        borderRadius: '6px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        transition: 'color 0.2s, background 0.2s'
                                      }}
                                      onMouseEnter={(e) => {
                                        e.currentTarget.style.color = '#3b82f6';
                                        e.currentTarget.style.background = 'rgba(59, 130, 246, 0.08)';
                                      }}
                                      onMouseLeave={(e) => {
                                        e.currentTarget.style.color = 'rgba(255, 255, 255, 0.45)';
                                        e.currentTarget.style.background = 'transparent';
                                      }}
                                      title="Pronounce word"
                                    >
                                      <Volume2 size={13} />
                                    </button>

                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmModal({
                                          isOpen: true,
                                          message: `ต้องการลบคำว่า "${item.word}" ออกจาก Deck จริงๆ หรือไม่?`,
                                          onConfirm: () => {
                                            deleteWordFromDeck(item.id);
                                          }
                                        });
                                      }}
                                      style={{
                                        background: 'transparent',
                                        border: 'none',
                                        color: 'rgba(239, 68, 68, 0.45)',
                                        cursor: 'pointer',
                                        padding: '4px',
                                        borderRadius: '6px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        transition: 'color 0.2s, background 0.2s'
                                      }}
                                      onMouseEnter={(e) => {
                                        e.currentTarget.style.color = '#ef4444';
                                        e.currentTarget.style.background = 'rgba(239, 68, 68, 0.08)';
                                      }}
                                      onMouseLeave={(e) => {
                                        e.currentTarget.style.color = 'rgba(239, 68, 68, 0.45)';
                                        e.currentTarget.style.background = 'transparent';
                                      }}
                                      title="Delete word from deck"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </div>

                                {/* Image Thumbnail Box */}
                                {item.videoUrl && (
                                  <div style={{ width: '96px', height: '96px', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)', flexShrink: 0, boxShadow: '0 4px 12px rgba(0,0,0,0.3)', alignSelf: 'center' }}>
                                    <img 
                                      src={cleanMediaUrl(item.videoUrl)} 
                                      alt={item.word} 
                                      draggable="false"
                                      onDragStart={(e) => e.preventDefault()}
                                      style={{ width: '100%', height: '100%', objectFit: 'cover', userSelect: 'none', WebkitUserDrag: 'none' }} 
                                    />
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* BACK SIDE (Thai Translation + rating buttons) */}
                            <div 
                              className="glass-panel flip-card-back"
                              style={{
                                padding: '1.1rem',
                                borderLeft: `4px solid ${srsColor}`,
                                background: 'rgba(255, 255, 255, 0.02)',
                                borderTop: '1px solid rgba(255, 255, 255, 0.04)',
                                borderRight: '1px solid rgba(255, 255, 255, 0.04)',
                                borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
                                borderRadius: '16px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.85rem',
                                textAlign: 'left',
                                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)',
                                backdropFilter: lowGraphics ? 'none' : 'blur(10px)',
                                WebkitBackdropFilter: 'blur(10px)',
                                cursor: 'pointer',
                                userSelect: 'none',
                                position: isFlipped ? 'relative' : 'absolute',
                                inset: isFlipped ? 'auto' : 0,
                                visibility: isFlipped ? 'visible' : 'hidden',
                                pointerEvents: isFlipped ? 'auto' : 'none',
                                backfaceVisibility: 'hidden',
                                transform: 'rotateY(180deg)',
                                boxSizing: 'border-box',
                                overflow: 'hidden'
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'stretch', gap: '1rem', width: '100%' }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                                    <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'white', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                      {item.word}
                                      <span style={{ fontSize: '0.62rem', background: 'rgba(255,255,255,0.08)', color: 'var(--text-secondary)', padding: '0.1rem 0.35rem', borderRadius: '4px', fontWeight: 600 }}>
                                        {shortenPos(item.pos)}
                                      </span>
                                    </h3>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmModal({
                                        isOpen: true,
                                        message: `ต้องการลบคำว่า "${item.word}" ออกจาก Deck จริงๆ หรือไม่?`,
                                        onConfirm: () => {
                                          deleteWordFromDeck(item.id);
                                        }
                                      });
                                      }}
                                      style={{
                                        background: 'transparent',
                                        border: 'none',
                                        color: 'rgba(239, 68, 68, 0.45)',
                                        cursor: 'pointer',
                                        padding: '4px',
                                        borderRadius: '6px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        transition: 'color 0.2s, background 0.2s'
                                      }}
                                      onMouseEnter={(e) => {
                                        e.currentTarget.style.color = '#ef4444';
                                        e.currentTarget.style.background = 'rgba(239, 68, 68, 0.08)';
                                      }}
                                      onMouseLeave={(e) => {
                                        e.currentTarget.style.color = 'rgba(239, 68, 68, 0.45)';
                                        e.currentTarget.style.background = 'transparent';
                                      }}
                                      title="Delete word from deck"
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </div>

                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.5rem' }}>
                                    <p style={{ margin: 0, fontSize: '1.05rem', color: '#facc15', fontWeight: 800, lineHeight: '1.3' }}>
                                      {thaiTranslation || 'ไม่มีคำแปลภาษาไทย'}
                                    </p>
                                    {parsedMeaning?.scenes?.[0]?.meaning && (
                                      <p style={{ margin: 0, fontSize: '0.85rem', color: 'rgba(255,255,255,0.7)', fontWeight: 600, lineHeight: '1.3' }}>
                                        {highlightThaiTranslation(parsedMeaning.scenes[0].meaning, thaiTranslation)}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {/* Image Thumbnail Box */}
                                {item.videoUrl && (
                                  <div style={{ width: '96px', height: '96px', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)', flexShrink: 0, boxShadow: '0 4px 12px rgba(0,0,0,0.3)', alignSelf: 'center' }}>
                                    <img 
                                      src={cleanMediaUrl(item.videoUrl)} 
                                      alt={item.word} 
                                      draggable="false"
                                      onDragStart={(e) => e.preventDefault()}
                                      style={{ width: '100%', height: '100%', objectFit: 'cover', userSelect: 'none', WebkitUserDrag: 'none' }} 
                                    />
                                  </div>
                                )}
                              </div>

                              {/* FSRS Rating Buttons (shown directly at the bottom of back side) */}
                              <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '0.65rem', marginTop: '0.35rem' }}>
                                <div style={{ display: 'flex', gap: '0.3rem', width: '100%' }}>
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateWordSrs(item.id, 'again');
                                    }}
                                    className="glass-button"
                                    style={{ 
                                      flex: 1.2, 
                                      padding: '0.35rem 0.2rem', 
                                      fontSize: '0.62rem', 
                                      borderRadius: '8px',
                                      background: item.srsLevel === 'Learning' ? 'rgba(203, 213, 225, 0.15)' : 'transparent',
                                      borderColor: 'rgba(203, 213, 225, 0.25)',
                                      color: '#cbd5e1',
                                      fontWeight: 800
                                    }}
                                  >
                                    Again (Learning)
                                  </button>
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateWordSrs(item.id, 'hard');
                                    }}
                                    className="glass-button"
                                    style={{ 
                                      flex: 1, 
                                      padding: '0.35rem 0.2rem', 
                                      fontSize: '0.62rem', 
                                      borderRadius: '8px',
                                      background: item.srsLevel === 'Hard' ? 'rgba(239, 68, 68, 0.15)' : 'transparent',
                                      borderColor: 'rgba(239, 68, 68, 0.25)',
                                      color: '#ef4444',
                                      fontWeight: 800
                                    }}
                                  >
                                    Hard
                                  </button>
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateWordSrs(item.id, 'normal');
                                    }}
                                    className="glass-button"
                                    style={{ 
                                      flex: 1, 
                                      padding: '0.35rem 0.2rem', 
                                      fontSize: '0.62rem', 
                                      borderRadius: '8px',
                                      background: item.srsLevel === 'Normal' ? 'rgba(16, 185, 129, 0.15)' : 'transparent',
                                      borderColor: 'rgba(16, 185, 129, 0.25)',
                                      color: '#10b981',
                                      fontWeight: 800
                                    }}
                                  >
                                    Good (Normal)
                                  </button>
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateWordSrs(item.id, 'easy');
                                    }}
                                    className="glass-button"
                                    style={{ 
                                      flex: 1, 
                                      padding: '0.35rem 0.2rem', 
                                      fontSize: '0.62rem', 
                                      borderRadius: '8px',
                                      background: (item.srsLevel === 'Easy' || item.srsLevel === 'Super Easy') ? 'rgba(59, 130, 246, 0.15)' : 'transparent',
                                      borderColor: 'rgba(59, 130, 246, 0.25)',
                                      color: '#3b82f6',
                                      fontWeight: 800
                                    }}
                                  >
                                    Easy
                                  </button>
                                </div>
                              </div>
                            </div>

                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    );
  };

  const renderWordTooltip = () => {
    if (tooltipStack.length === 0) return null;
    const isCurrentCardWord = !!(
      wordObj?.word &&
      activeTooltipWord &&
      wordsMatchForLookup(activeTooltipWord, wordObj.word)
    );
    const activeRichData = tooltipDetails?.rawDetails || richCardData || {};
    const getWordList = (...keys) => {
      for (const key of keys) {
        const value = activeRichData?.[key] || activeRichData?.englishExplanation?.[key];
        if (Array.isArray(value)) {
          return value.map(item => String(item).trim()).filter(Boolean).slice(0, 6);
        }
        if (typeof value === 'string' && value.trim()) {
          return value.split(/[,|/]/).map(item => item.trim()).filter(Boolean).slice(0, 6);
        }
      }
      return [];
    };
    const extraContexts = [
      ...(Array.isArray(activeRichData?.moreContexts) ? activeRichData.moreContexts : [])
        .map(context => {
          if (typeof context === 'string') return context;
          const label = context?.label ? `${context.label}: ` : '';
          const sentence = context?.sentence || '';
          const note = context?.note ? ` (${context.note})` : '';
          return sentence ? `${label}${sentence}${note}` : '';
        })
        .filter(Boolean),
      ...(Array.isArray(activeRichData?.scenes) ? activeRichData.scenes : [])
        .map(scene => scene?.dialogue)
        .filter(Boolean),
      activeRichData?.englishExplanation?.phrase
    ]
      .filter(Boolean)
      .filter((text, idx, arr) => arr.indexOf(text) === idx)
      .slice(0, 3);
    const fallbackLexical = tooltipLexicalFallback[activeTooltipWord?.toLowerCase().trim()] || {};
    const synonymWords = getWordList('synonyms').length > 0
      ? getWordList('synonyms')
      : (fallbackLexical.synonyms || []);
    const nearWords = getWordList('nearWords', 'relatedWords').length > 0
      ? getWordList('nearWords', 'relatedWords')
      : (fallbackLexical.nearWords || []);
    const familyWords = getWordList('wordFamily', 'wordFamilies', 'family').length > 0
      ? getWordList('wordFamily', 'wordFamilies', 'family')
      : (fallbackLexical.wordFamily || []);
    const hasDeepData = isCurrentCardWord && (extraContexts.length > 0 || synonymWords.length > 0 || nearWords.length > 0 || familyWords.length > 0 || fallbackLexical.status === 'loading');

    const renderWordChip = (label, accent = '#f97316') => (
      <button
        key={label}
        onClick={(e) => {
          e.stopPropagation();
          handleWordClick(label);
        }}
        className="glass-button animate-scale"
        style={{
          padding: '0.35rem 0.55rem',
          borderRadius: '999px',
          fontSize: '0.68rem',
          fontWeight: 850,
          color: accent,
          borderColor: `${accent}40`,
          background: `${accent}12`,
          lineHeight: 1
        }}
      >
        {label}
      </button>
    );

    return (
      <AnimatePresence>
        <div style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 15000,
          background: lowGraphics ? 'rgba(0,0,0,0.84)' : 'rgba(0,0,0,0.78)',
          backdropFilter: lowGraphics ? 'none' : 'blur(8px)',
          WebkitBackdropFilter: lowGraphics ? 'none' : 'blur(8px)'
        }}
        onClick={() => {
          setTooltipStack(prev => prev.slice(0, -1));
        }}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '85%',
              maxWidth: isCurrentCardWord ? '350px' : '320px',
              maxHeight: '78vh',
              overflowY: 'auto',
              background: (localStorage.getItem('memeng_tutorial_done') !== 'true' && localStorage.getItem('memeng_tutorial_started') === 'true')
                ? 'rgba(15, 23, 42, 0.99)'
                : (lowGraphics ? 'rgba(12, 14, 18, 0.98)' : 'rgba(12, 14, 18, 0.94)'),
              backdropFilter: (localStorage.getItem('memeng_tutorial_done') !== 'true' && localStorage.getItem('memeng_tutorial_started') === 'true')
                ? 'none'
                : (lowGraphics ? 'none' : 'blur(20px)'),
              borderRadius: '24px',
              border: '1px solid rgba(255,255,255,0.12)',
              boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
              padding: '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              position: 'relative'
            }}
          >
            {/* Close Button */}
            <button 
              onClick={() => {
                setTooltipStack(prev => prev.slice(0, -1));
              }}
              className="glass-button animate-scale"
              style={{
                position: 'absolute',
                top: '12px',
                right: '12px',
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                padding: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255,255,255,0.03)',
                borderColor: 'rgba(255,255,255,0.08)',
                cursor: 'pointer'
              }}
            >
              <X size={10} color="white" />
            </button>

            {/* Word Row & Info Container (tutorial target) */}
            <div id="tutorial-tooltip-info-container" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginRight: '24px' }}>
              <span style={{ fontSize: '1.4rem', fontWeight: 900, color: 'white', letterSpacing: '-0.01em' }}>
                {activeTooltipWord}
              </span>
              {tooltipDetails?.pos && (
                <span className="badge-neon" style={{ fontSize: '0.55rem', padding: '0.1rem 0.35rem' }}>
                  {tooltipDetails.pos}
                </span>
              )}
              {/* Audio Pronunciation Button */}
              <button 
                id="tutorial-tooltip-speak-btn"
                onClick={() => {
                  handleSpeak(activeTooltipWord);
                  window.dispatchEvent(new Event('tutorial-tooltip-spoken'));
                }} 
                className="glass-button animate-scale" 
                style={{ 
                  width: '24px', 
                  height: '24px', 
                  borderRadius: '50%', 
                  padding: 0, 
                  background: 'rgba(255,255,255,0.03)', 
                  borderColor: 'rgba(255,255,255,0.08)', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  cursor: 'pointer' 
                }}
              >
                <Volume2 size={10} color="var(--accent-hover)" />
              </button>
            </div>

            {/* Content loading state */}
            {isSearchingTooltipWord ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', alignItems: 'center', justifyContent: 'center', padding: '1rem 0', color: 'rgba(255,255,255,0.65)', fontSize: '0.75rem', fontWeight: 800 }}>
                <Loader2 size={24} className="spin" color="#ff7a00" />
                <span>Looking up word...</span>
              </div>
            ) : (
              <>
                {/* Definitions */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {/* English Definition */}
                  <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.45 }}>
                    <span style={{ color: 'rgba(255,255,255,0.3)', fontWeight: 800, textTransform: 'uppercase', fontSize: '0.55rem', display: 'block', marginBottom: '0.1rem' }}>Definition</span>
                    {renderInteractiveSentence(tooltipDetails?.definition, null, handleWordClick)}
                  </div>
                  {/* Thai Definition */}
                  <div style={{ fontSize: '0.82rem', color: '#10b981', fontWeight: 600 }}>
                    <span style={{ color: 'rgba(16,185,129,0.4)', fontWeight: 800, textTransform: 'uppercase', fontSize: '0.55rem', display: 'block', marginBottom: '0.1rem' }}>Thai Translation</span>
                    {renderInteractiveSentence(tooltipDetails?.translation, null, handleWordClick)}
                  </div>

                  {hasDeepData && (
                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', marginTop: '0.25rem', paddingTop: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span style={{ color: 'rgba(255,255,255,0.82)', fontWeight: 900, fontSize: '0.78rem' }}>Deepen this word</span>
                        <span style={{ color: 'rgba(255,255,255,0.35)', fontWeight: 800, fontSize: '0.56rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Same card</span>
                      </div>

                      {extraContexts.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <span style={{ color: 'rgba(255,255,255,0.34)', fontWeight: 900, textTransform: 'uppercase', fontSize: '0.55rem' }}>More contexts</span>
                          {extraContexts.map((contextText, idx) => (
                            <div key={`${contextText}-${idx}`} style={{ padding: '0.55rem 0.65rem', borderRadius: '14px', background: 'rgba(255,255,255,0.035)', border: '1px solid rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.8)', fontSize: '0.76rem', lineHeight: 1.35, fontWeight: 650 }}>
                              {renderInteractiveSentence(contextText, activeTooltipWord, handleWordClick)}
                            </div>
                          ))}
                        </div>
                      )}

                      {fallbackLexical.status === 'loading' && synonymWords.length === 0 && nearWords.length === 0 && familyWords.length === 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'rgba(255,255,255,0.42)', fontSize: '0.68rem', fontWeight: 800 }}>
                          <Loader2 size={11} className="spin" />
                          <span>Loading synonyms and related words</span>
                        </div>
                      )}

                      {synonymWords.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <span style={{ color: 'rgba(255,255,255,0.34)', fontWeight: 900, textTransform: 'uppercase', fontSize: '0.55rem' }}>Synonyms</span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                            {synonymWords.map(word => renderWordChip(word, '#f97316'))}
                          </div>
                        </div>
                      )}

                      {nearWords.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <span style={{ color: 'rgba(255,255,255,0.34)', fontWeight: 900, textTransform: 'uppercase', fontSize: '0.55rem' }}>Near words</span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                            {nearWords.map(word => renderWordChip(word, '#a78bfa'))}
                          </div>
                        </div>
                      )}

                      {familyWords.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <span style={{ color: 'rgba(255,255,255,0.34)', fontWeight: 900, textTransform: 'uppercase', fontSize: '0.55rem' }}>Word family</span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                            {familyWords.map(word => renderWordChip(word, '#38bdf8'))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
            </div>{/* close tutorial-tooltip-info-container */}

                {/* Add to Deck Action Button */}
                <div style={{ marginTop: '0.4rem' }}>
                  {tooltipDetails?.alreadyInDeck ? (
                    <button 
                      disabled 
                      className="glass-button" 
                      style={{ 
                        width: '100%', 
                        fontSize: '0.75rem', 
                        padding: '0.5rem', 
                        borderRadius: '12px', 
                        background: 'rgba(16,185,129,0.08)', 
                        borderColor: 'rgba(16,185,129,0.2)', 
                        color: '#10b981', 
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.3rem'
                      }}
                    >
                      <CheckCircle size={11} />
                      <span>Already in Deck</span>
                    </button>
                  ) : tooltipDetails?.lookupFailed ? (
                    <button
                      onClick={retryTooltipLookup}
                      className="glass-button"
                      style={{
                        width: '100%',
                        fontSize: '0.75rem',
                        padding: '0.5rem',
                        borderRadius: '12px',
                        fontWeight: 800,
                        color: '#fbbf24',
                        borderColor: 'rgba(251,191,36,0.35)',
                        background: 'rgba(251,191,36,0.08)'
                      }}
                    >
                      Try again
                    </button>
                  ) : (
                    <button 
                      id="tutorial-tooltip-add-btn"
                      onClick={handleAddWordFromTooltip}
                      disabled={isAddingTooltipWord || !tooltipDetails?.rawDetails}
                      className="glass-button primary animate-scale" 
                      style={{ 
                        width: '100%', 
                        fontSize: '0.75rem', 
                        padding: '0.5rem', 
                        borderRadius: '12px', 
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.3rem',
                        background: 'linear-gradient(135deg, #f97316 0%, #ef4444 100%)',
                        border: 'none',
                        boxShadow: '0 4px 15px rgba(239, 68, 68, 0.25)',
                        opacity: tooltipDetails?.rawDetails ? 1 : 0.45,
                        cursor: tooltipDetails?.rawDetails ? 'pointer' : 'not-allowed'
                      }}
                    >
                      {isAddingTooltipWord ? (
                        <Loader2 size={11} className="spin" />
                      ) : (
                        <Sparkles size={11} />
                      )}
                      <span>Add to Deck</span>
                    </button>
                  )}
                </div>
          </motion.div>
        </div>
      </AnimatePresence>
    );
  };

  const renderUnlockedModal = () => {
    return (
      <>
        {/* Modal Overlay */}
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          exit={{ opacity: 0 }}
          style={{ 
            position: 'absolute', 
            inset: 0, 
            background: lowGraphics ? '#050508' : 'rgba(5, 5, 8, 0.9)', 
            zIndex: 15000, 
            backdropFilter: lowGraphics ? 'none' : 'blur(20px)' 
          }}
        />
        {/* Modal Container */}
        <div style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 16000,
          pointerEvents: 'none'
        }}>
          <motion.div
            initial={{ scale: 0.95, y: 30, opacity: 0 }} 
            animate={{ scale: 1, y: 0, opacity: 1 }} 
            exit={{ scale: 0.95, y: 30, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            style={{
              pointerEvents: 'auto',
              width: '92%', 
              maxWidth: '400px', 
              height: '82%', 
              background: 'radial-gradient(circle at 50% 0%, rgba(212, 175, 55, 0.12) 0%, rgba(8, 9, 11, 0.95) 100%)',
              backdropFilter: lowGraphics ? 'none' : 'blur(30px) saturate(180%)',
              WebkitBackdropFilter: 'blur(30px) saturate(180%)',
              borderRadius: '28px', 
              border: '1px solid rgba(212, 175, 55, 0.2)', 
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.95), inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 0 35px rgba(212, 175, 55, 0.08)',
              display: 'flex', 
              flexDirection: 'column', 
              overflow: 'hidden',
              padding: '1.5rem 1rem'
            }}
          >
            {/* Header */}
            <div style={{ textAlign: 'center', marginBottom: '1.25rem', flexShrink: 0 }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: 'rgba(212, 175, 55, 0.12)',
                border: '1px solid rgba(212, 175, 55, 0.25)',
                boxShadow: '0 0 20px rgba(212, 175, 55, 0.2)',
                marginBottom: '0.75rem'
              }}>
                <Sparkles size={22} color="#d4af37" className="pulse" />
              </div>
              <h2 style={{
                fontSize: '1.45rem',
                fontWeight: 950,
                margin: 0,
                background: 'linear-gradient(135deg, #ffffff 0%, #cbd5e1 50%, #d4af37 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                letterSpacing: '-0.8px'
              }}>
                {unlockedWords.length} Cards Unlocked!
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '0.2rem' }}>
                Tap cards to translate. Tap speaker for sound.
              </p>
            </div>

            {/* List of cards */}
            <div 
              className="scrollable-content"
              style={{ 
                flex: 1, 
                display: 'flex', 
                flexDirection: 'column', 
                gap: '1rem', 
                overflowY: 'auto',
                paddingRight: '4px',
                marginBottom: '1rem'
              }}
            >
              {unlockedWords.map((card, index) => {
                let parsedMeaning = parseMeaningField(card.meaning);
                const isChecked = selectedUnlockIds[card.id] !== false;
                const showThai = !!flippedUnlockIds[card.id];
                const definition = showThai
                  ? (parsedMeaning.thaiTranslation?.word || '')
                  : (parsedMeaning.englishExplanation?.definition || parsedMeaning.definition || 'No definition available.');

                return (
                  <motion.div
                    key={card.id || card.word || index}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.08, type: 'spring', stiffness: 260, damping: 20 }}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setFlippedUnlockIds(prev => ({ ...prev, [card.id]: !prev[card.id] }))}
                    style={{
                      position: 'relative',
                      height: '140px',
                      borderRadius: '16px',
                      overflow: 'hidden',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      background: 'rgba(255, 255, 255, 0.02)',
                      cursor: 'pointer',
                      flexShrink: 0,
                      boxShadow: '0 8px 20px rgba(0,0,0,0.3)'
                    }}
                  >
                    {/* SafeImage Background */}
                    <div style={{ position: 'absolute', inset: 0, zIndex: 1 }}>
                      <SafeImage 
                        keyword={card.word} 
                        alt={card.word} 
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                      />
                    </div>

                    {/* Dark gradient for text visibility */}
                    <div style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(to top, rgba(8, 9, 11, 0.95) 0%, rgba(8, 9, 11, 0.4) 60%, rgba(8, 9, 11, 0.75) 100%)',
                      zIndex: 2,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      padding: '0.75rem'
                    }} />

                    {/* Content on top of background */}
                    <div style={{
                      position: 'absolute',
                      inset: 0,
                      zIndex: 3,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      padding: '0.75rem'
                    }}>
                      {/* Top metadata */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{
                            fontSize: '0.62rem',
                            background: 'rgba(212, 175, 55, 0.18)',
                            color: '#fcd34d',
                            border: '1px solid rgba(212, 175, 55, 0.28)',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '6px',
                            fontWeight: 800,
                            textTransform: 'uppercase'
                          }}>
                            {card.cefrLevel || 'C1'}
                          </span>
                          
                          <span style={{
                            fontSize: '0.55rem',
                            background: 'rgba(255, 255, 255, 0.06)',
                            color: 'rgba(255, 255, 255, 0.65)',
                            border: '1px solid rgba(255, 255, 255, 0.1)',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '6px',
                            fontWeight: 800,
                            textTransform: 'uppercase'
                          }}>
                            {card.pos || 'n.'}
                          </span>
                        </div>

                        {/* Top-Right Checkbox */}
                        <div 
                          onClick={(e) => {
                            e.stopPropagation(); // prevent card flip
                            setSelectedUnlockIds(prev => ({ ...prev, [card.id]: !isChecked }));
                          }}
                          style={{
                            width: '20px',
                            height: '20px',
                            borderRadius: '6px',
                            background: isChecked ? 'linear-gradient(135deg, #f59e0b, #d97706)' : 'rgba(0, 0, 0, 0.4)',
                            border: "1.5px solid " + (isChecked ? "#f59e0b" : "rgba(255, 255, 255, 0.3)"),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            boxShadow: isChecked ? '0 0 10px rgba(245, 158, 11, 0.3)' : 'none',
                            transition: 'all 0.2s ease',
                            zIndex: 5
                          }}
                        >
                          {isChecked && <CheckCircle size={12} color="#000" strokeWidth={3} />}
                        </div>
                      </div>

                      {/* Bottom title & meaning */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', textAlign: 'left' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <h4 style={{
                            fontSize: '1.15rem',
                            fontWeight: 950,
                            margin: 0,
                            color: '#ffffff',
                            textShadow: '0 2px 4px rgba(0,0,0,0.6)',
                            letterSpacing: '-0.3px'
                          }}>
                            {card.word}
                          </h4>
                          <button
                            onClick={(e) => {
                              e.stopPropagation(); // prevent card flip
                              handleSpeak(card.word);
                            }}
                            style={{
                              background: 'rgba(255, 255, 255, 0.1)',
                              border: '1px solid rgba(255, 255, 255, 0.2)',
                              borderRadius: '50%',
                              width: '22px',
                              height: '22px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              color: '#fcd34d',
                              padding: 0,
                              outline: 'none',
                              transition: 'background 0.2s'
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.2)'}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)'}
                          >
                            <Volume2 size={12} />
                          </button>
                          {showThai && (
                            <span style={{ fontSize: '0.52rem', background: 'rgba(245, 158, 11, 0.2)', color: '#fcd34d', border: '1px solid rgba(245, 158, 11, 0.3)', padding: '1px 4px', borderRadius: '4px', fontWeight: 900, marginLeft: 'auto' }}>THAI</span>
                          )}
                        </div>
                        
                        <p style={{
                          margin: 0,
                          fontSize: '0.68rem',
                          color: showThai ? '#fcd34d' : 'rgba(255, 255, 255, 0.72)',
                          lineHeight: 1.35,
                          maxWidth: '95%',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          fontWeight: showThai ? 700 : 400
                        }}>
                          {definition}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {/* Bottom CTAs */}
            <div style={{ display: 'flex', gap: '8px', flexShrink: 0, width: '100%', marginTop: '0.5rem' }}>
              <button
                onClick={() => handleCloseUnlockedWords(false)}
                disabled={!!savingUnlockAction}
                className="glass-button animate-scale"
                style={{
                  flex: 1,
                  padding: '0.65rem',
                  fontSize: '0.85rem',
                  borderRadius: '18px',
                  fontWeight: 800,
                  background: 'rgba(255, 255, 255, 0.02)',
                  borderColor: 'rgba(255, 255, 255, 0.06)',
                  color: 'rgba(255, 255, 255, 0.75)',
                  opacity: savingUnlockAction ? 0.55 : 1,
                  cursor: savingUnlockAction ? 'wait' : 'pointer'
                }}
              >
                {savingUnlockAction === 'close' ? 'Saving...' : 'Close'}
              </button>
              <button
                onClick={() => handleCloseUnlockedWords(true)}
                disabled={!!savingUnlockAction}
                className="glass-button primary animate-scale"
                style={{
                  flex: 1.5,
                  padding: '0.65rem',
                  fontSize: '0.85rem',
                  borderRadius: '18px',
                  fontWeight: 900,
                  background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                  borderColor: 'transparent',
                  color: 'white',
                  boxShadow: '0 4px 15px rgba(217, 119, 6, 0.35)',
                  opacity: savingUnlockAction ? 0.55 : 1,
                  cursor: savingUnlockAction ? 'wait' : 'pointer'
                }}
              >
                {savingUnlockAction === 'study' ? 'Saving...' : 'Start Study'}
              </button>
            </div>
          </motion.div>
        </div>
      </>
    );
  };

  const renderInterestingWordsModal = () => {
    const unadded = interestingWords.filter(w => !rawVocab.some(v => v?.word?.toLowerCase() === w.word.toLowerCase()));
    
    return (
      <>
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          exit={{ opacity: 0 }}
          style={{ position: 'absolute', inset: 0, background: lowGraphics ? '#050508' : 'rgba(5, 5, 8, 0.9)', zIndex: 15000, backdropFilter: lowGraphics ? 'none' : 'blur(20px)' }}
        />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 16000, pointerEvents: 'none' }}>
          <motion.div
            initial={{ scale: 0.95, y: 30, opacity: 0 }} 
            animate={{ scale: 1, y: 0, opacity: 1 }} 
            exit={{ scale: 0.95, y: 30, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            style={{
              pointerEvents: 'auto',
              width: '92%', 
              maxWidth: '400px', 
              height: '82%', 
              background: 'radial-gradient(circle at 50% 0%, rgba(59, 130, 246, 0.12) 0%, rgba(8, 9, 11, 0.95) 100%)',
              backdropFilter: lowGraphics ? 'none' : 'blur(30px) saturate(180%)',
              WebkitBackdropFilter: 'blur(30px) saturate(180%)',
              borderRadius: '28px', 
              border: '1px solid rgba(59, 130, 246, 0.2)', 
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.95), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
              display: 'flex', 
              flexDirection: 'column', 
              overflow: 'hidden',
              padding: '1.5rem 1rem'
            }}
          >
            <div style={{ textAlign: 'center', marginBottom: '1.25rem', flexShrink: 0 }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: 'rgba(59, 130, 246, 0.12)',
                border: '1px solid rgba(59, 130, 246, 0.25)',
                marginBottom: '0.75rem'
              }}>
                <Compass size={22} color="#3b82f6" />
              </div>
              <h2 style={{
                fontSize: '1.45rem',
                fontWeight: 950,
                margin: 0,
                background: 'linear-gradient(135deg, #ffffff 0%, #cbd5e1 50%, #3b82f6 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                letterSpacing: '-0.8px'
              }}>
                Today's Interesting Words
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '0.2rem' }}>
                Tap cards to translate. Tap speaker for sound.
              </p>
            </div>

            <div className="scrollable-content" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '1rem', overflowY: 'auto', paddingRight: '4px', marginBottom: '1rem' }}>
              {unadded.map((card, index) => {
                const parsedMeaning = parseMeaningField(card.meaning);
                const isChecked = selectedInterestingWords[card.word] !== false;
                const showThai = !!flippedInterestingWords[card.word];
                const definition = showThai
                  ? (parsedMeaning.thaiTranslation?.word || '')
                  : (parsedMeaning.englishExplanation?.definition || parsedMeaning.definition || 'No definition available.');

                return (
                  <motion.div
                    key={`${card.word}-${index}`}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.08, type: 'spring', stiffness: 260, damping: 20 }}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setFlippedInterestingWords(prev => ({ ...prev, [card.word]: !prev[card.word] }))}
                    style={{
                      position: 'relative',
                      height: '140px',
                      borderRadius: '16px',
                      overflow: 'hidden',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      background: 'rgba(255, 255, 255, 0.02)',
                      cursor: 'pointer',
                      flexShrink: 0,
                      boxShadow: '0 8px 20px rgba(0,0,0,0.3)'
                    }}
                  >
                    <div style={{ position: 'absolute', inset: 0, zIndex: 1 }}>
                      <SafeImage src={card.videoUrl || parsedMeaning.savedSceneImages?.[0] || ''} keyword={parsedMeaning.imagePrompts?.[0] || parsedMeaning.scenes?.[0]?.situation || card.word} alt={card.word} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                    <div style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(to top, rgba(8, 9, 11, 0.95) 0%, rgba(8, 9, 11, 0.4) 60%, rgba(8, 9, 11, 0.75) 100%)',
                      zIndex: 2,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      padding: '0.75rem'
                    }} />
                    <div style={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '0.75rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '0.62rem', background: 'rgba(59, 130, 246, 0.18)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.28)', padding: '0.15rem 0.45rem', borderRadius: '6px', fontWeight: 800 }}>
                            {card.cefrLevel || 'C1'}
                          </span>
                          <span style={{ fontSize: '0.55rem', background: 'rgba(255, 255, 255, 0.06)', color: 'rgba(255, 255, 255, 0.65)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '0.15rem 0.45rem', borderRadius: '6px', fontWeight: 800 }}>
                            {card.pos || 'n.'}
                          </span>
                        </div>
                        <div 
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedInterestingWords(prev => ({ ...prev, [card.word]: !isChecked }));
                          }}
                          style={{
                            width: '20px',
                            height: '20px',
                            borderRadius: '6px',
                            background: isChecked ? 'linear-gradient(135deg, #3b82f6, #1d4ed8)' : 'rgba(0, 0, 0, 0.4)',
                            border: "1.5px solid " + (isChecked ? "#3b82f6" : "rgba(255, 255, 255, 0.3)"),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                            zIndex: 5
                          }}
                        >
                          {isChecked && <CheckCircle size={12} color="#fff" strokeWidth={3} />}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', textAlign: 'left' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <h4 style={{ fontSize: '1.15rem', fontWeight: 950, margin: 0, color: '#ffffff', textShadow: '0 2px 4px rgba(0,0,0,0.6)' }}>
                            {card.word}
                          </h4>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSpeak(card.word);
                            }}
                            style={{
                              background: 'rgba(255, 255, 255, 0.1)',
                              border: '1px solid rgba(255, 255, 255, 0.2)',
                              borderRadius: '50%',
                              width: '22px',
                              height: '22px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              color: '#60a5fa',
                              padding: 0
                            }}
                          >
                            <Volume2 size={12} />
                          </button>
                          {showThai && (
                            <span style={{ fontSize: '0.52rem', background: 'rgba(59, 130, 246, 0.2)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)', padding: '1px 4px', borderRadius: '4px', fontWeight: 900, marginLeft: 'auto' }}>THAI</span>
                          )}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.68rem', color: showThai ? '#60a5fa' : 'rgba(255, 255, 255, 0.72)', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {definition}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: '8px', flexShrink: 0, width: '100%' }}>
              <button
                onClick={() => setShowInterestingModal(false)}
                className="glass-button animate-scale"
                style={{ flex: 1, padding: '0.65rem', fontSize: '0.85rem', borderRadius: '18px', fontWeight: 800, background: 'rgba(255, 255, 255, 0.02)', color: 'rgba(255, 255, 255, 0.75)' }}
              >
                Skip
              </button>
              <button
                onClick={handleAddInterestingWords}
                className="glass-button primary animate-scale"
                style={{ flex: 1.5, padding: '0.65rem', fontSize: '0.85rem', borderRadius: '18px', fontWeight: 900, background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)', color: 'white' }}
              >
                Add Selected
              </button>
            </div>
          </motion.div>
        </div>
      </>
    );
  };

  const renderCollectionChoiceModal = () => {
    const categories = [
      { name: 'Movie Words', theme: 'from linear-gradient(135deg, #e11d48, #be123c)', accent: '#e11d48' },
      { name: 'Music Words', theme: 'from linear-gradient(135deg, #8b5cf6, #6d28d9)', accent: '#8b5cf6' },
      { name: 'Business Words', theme: 'from linear-gradient(135deg, #059669, #047857)', accent: '#059669' }
    ];

    return (
      <>
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          exit={{ opacity: 0 }}
          style={{ position: 'absolute', inset: 0, background: lowGraphics ? '#050508' : 'rgba(5, 5, 8, 0.95)', zIndex: 15000, backdropFilter: lowGraphics ? 'none' : 'blur(25px)' }}
        />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 16000, pointerEvents: 'none' }}>
          <motion.div
            initial={{ scale: 0.95, y: 30, opacity: 0 }} 
            animate={{ scale: 1, y: 0, opacity: 1 }} 
            exit={{ scale: 0.95, y: 30, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            style={{
              pointerEvents: 'auto',
              width: '92%', 
              maxWidth: '380px', 
              background: 'linear-gradient(185deg, rgba(255, 255, 255, 0.05) 0%, rgba(0, 0, 0, 0.9) 100%)',
              backdropFilter: lowGraphics ? 'none' : 'blur(30px) saturate(180%)',
              borderRadius: '28px', 
              border: '1px solid rgba(255, 255, 255, 0.08)', 
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.95)',
              display: 'flex', 
              flexDirection: 'column', 
              padding: '2rem 1.25rem'
            }}
          >
            <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '44px',
                height: '44px',
                borderRadius: '50%',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                marginBottom: '0.75rem'
              }}>
                <BookOpen size={20} color="#a78bfa" />
              </div>
              <h2 style={{
                fontSize: '1.35rem',
                fontWeight: 950,
                margin: 0,
                color: '#ffffff',
                letterSpacing: '-0.5px'
              }}>
                Expand Your Vocabulary
              </h2>
              <p style={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: '0.75rem', marginTop: '0.3rem' }}>
                Select a collection to import new words
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
              {collectionCategories.map((cat) => (
                <motion.button
                  key={cat.name}
                  whileHover={{ scale: 1.01, border: '1px solid rgba(255, 255, 255, 0.15)' }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => handleSelectCollection(cat.name)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '1rem 1.25rem',
                    borderRadius: '18px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.05)',
                    color: 'white',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    textAlign: 'left'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <span style={{
                      fontSize: '0.52rem',
                      background: 'rgba(255, 255, 255, 0.06)',
                      color: cat.accent,
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      padding: '2px 6px',
                      borderRadius: '6px',
                      fontWeight: 900,
                      textTransform: 'uppercase'
                    }}>
                      Curated
                    </span>
                    <span style={{ fontSize: '0.95rem', fontWeight: 800 }}>{cat.name}</span>
                  </div>
                  <div style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    background: 'rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '1px solid rgba(255, 255, 255, 0.08)'
                  }}>
                    <ArrowRight size={14} color="rgba(255, 255, 255, 0.7)" />
                  </div>
                </motion.button>
              ))}
            </div>

            <button
              onClick={() => setShowCollectionChoice(false)}
              className="glass-button animate-scale"
              style={{
                width: '100%',
                padding: '0.7rem',
                fontSize: '0.85rem',
                borderRadius: '16px',
                fontWeight: 800,
                background: 'rgba(255, 255, 255, 0.02)',
                color: 'rgba(255, 255, 255, 0.5)'
              }}
            >
              Maybe Later
            </button>
          </motion.div>
        </div>
      </>
    );
  };

  const renderCollectionImportModal = () => {
    if (!selectedCollection) return null;
    const colWords = activeCollectionWords;
    const unadded = colWords.filter(w => !rawVocab.some(v => v && v.word && v.word.toLowerCase() === w.word.toLowerCase()));

    return (
      <>
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          exit={{ opacity: 0 }}
          style={{ position: 'absolute', inset: 0, background: lowGraphics ? '#050508' : 'rgba(5, 5, 8, 0.9)', zIndex: 15000, backdropFilter: lowGraphics ? 'none' : 'blur(20px)' }}
        />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 16000, pointerEvents: 'none' }}>
          <motion.div
            initial={{ scale: 0.95, y: 30, opacity: 0 }} 
            animate={{ scale: 1, y: 0, opacity: 1 }} 
            exit={{ scale: 0.95, y: 30, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            style={{
              pointerEvents: 'auto',
              width: '92%', 
              maxWidth: '400px', 
              height: '82%', 
              background: 'radial-gradient(circle at 50% 0%, rgba(167, 139, 250, 0.12) 0%, rgba(8, 9, 11, 0.95) 100%)',
              backdropFilter: lowGraphics ? 'none' : 'blur(30px) saturate(180%)',
              WebkitBackdropFilter: 'blur(30px) saturate(180%)',
              borderRadius: '28px', 
              border: '1px solid rgba(167, 139, 250, 0.2)', 
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.95)',
              display: 'flex', 
              flexDirection: 'column', 
              overflow: 'hidden',
              padding: '1.5rem 1rem'
            }}
          >
            <div style={{ textAlign: 'center', marginBottom: '1.25rem', flexShrink: 0 }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: 'rgba(167, 139, 250, 0.12)',
                border: '1px solid rgba(167, 139, 250, 0.25)',
                marginBottom: '0.75rem'
              }}>
                <Plus size={22} color="#a78bfa" />
              </div>
              <h2 style={{
                fontSize: '1.45rem',
                fontWeight: 950,
                margin: 0,
                background: 'linear-gradient(135deg, #ffffff 0%, #cbd5e1 50%, #a78bfa 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                letterSpacing: '-0.8px'
              }}>
                {selectedCollection}
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '0.2rem' }}>
                Tap cards to translate. Tap speaker for sound.
              </p>
            </div>

            <div className="scrollable-content" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '1rem', overflowY: 'auto', paddingRight: '4px', marginBottom: '1rem' }}>
              {unadded.map((card, index) => {
                const parsedMeaning = parseMeaningField(card.meaning);
                const isChecked = selectedCollectionWords[card.word] !== false;
                const showThai = !!flippedCollectionWords[card.word];
                const definition = showThai
                  ? (parsedMeaning.thaiTranslation?.word || '')
                  : (parsedMeaning.englishExplanation?.definition || parsedMeaning.definition || 'No definition available.');

                return (
                  <motion.div
                    key={`${card.word}-${index}`}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.08, type: 'spring', stiffness: 260, damping: 20 }}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setFlippedCollectionWords(prev => ({ ...prev, [card.word]: !prev[card.word] }))}
                    style={{
                      position: 'relative',
                      height: '140px',
                      borderRadius: '16px',
                      overflow: 'hidden',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      background: 'rgba(255, 255, 255, 0.02)',
                      cursor: 'pointer',
                      flexShrink: 0,
                      boxShadow: '0 8px 20px rgba(0,0,0,0.3)'
                    }}
                  >
                    <div style={{ position: 'absolute', inset: 0, zIndex: 1 }}>
                      <SafeImage src={card.videoUrl || parsedMeaning.savedSceneImages?.[0] || ''} keyword={parsedMeaning.imagePrompts?.[0] || parsedMeaning.scenes?.[0]?.situation || card.word} alt={card.word} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                    <div style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(to top, rgba(8, 9, 11, 0.95) 0%, rgba(8, 9, 11, 0.4) 60%, rgba(8, 9, 11, 0.75) 100%)',
                      zIndex: 2,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      padding: '0.75rem'
                    }} />
                    <div style={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '0.75rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '0.62rem', background: 'rgba(167, 139, 250, 0.18)', color: '#c084fc', border: '1px solid rgba(167, 139, 250, 0.28)', padding: '0.15rem 0.45rem', borderRadius: '6px', fontWeight: 800 }}>
                            {card.cefrLevel || 'C1'}
                          </span>
                          <span style={{ fontSize: '0.55rem', background: 'rgba(255, 255, 255, 0.06)', color: 'rgba(255, 255, 255, 0.65)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '0.15rem 0.45rem', borderRadius: '6px', fontWeight: 800 }}>
                            {card.pos || 'n.'}
                          </span>
                        </div>
                        <div 
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCollectionWords(prev => ({ ...prev, [card.word]: !isChecked }));
                          }}
                          style={{
                            width: '20px',
                            height: '20px',
                            borderRadius: '6px',
                            background: isChecked ? 'linear-gradient(135deg, #8b5cf6, #6d28d9)' : 'rgba(0, 0, 0, 0.4)',
                            border: "1.5px solid " + (isChecked ? "#8b5cf6" : "rgba(255, 255, 255, 0.3)"),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                            zIndex: 5
                          }}
                        >
                          {isChecked && <CheckCircle size={12} color="#fff" strokeWidth={3} />}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', textAlign: 'left' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <h4 style={{ fontSize: '1.15rem', fontWeight: 950, margin: 0, color: '#ffffff', textShadow: '0 2px 4px rgba(0,0,0,0.6)' }}>
                            {card.word}
                          </h4>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSpeak(card.word);
                            }}
                            style={{
                              background: 'rgba(255, 255, 255, 0.1)',
                              border: '1px solid rgba(255, 255, 255, 0.2)',
                              borderRadius: '50%',
                              width: '22px',
                              height: '22px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              color: '#c084fc',
                              padding: 0
                            }}
                          >
                            <Volume2 size={12} />
                          </button>
                          {showThai && (
                            <span style={{ fontSize: '0.52rem', background: 'rgba(167, 139, 250, 0.2)', color: '#c084fc', border: '1px solid rgba(167, 139, 250, 0.3)', padding: '1px 4px', borderRadius: '4px', fontWeight: 900, marginLeft: 'auto' }}>THAI</span>
                          )}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.68rem', color: showThai ? '#c084fc' : 'rgba(255, 255, 255, 0.72)', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {definition}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: '8px', flexShrink: 0, width: '100%' }}>
              <button
                onClick={() => { setShowCollectionImport(false); setSelectedCollection(null); }}
                className="glass-button animate-scale"
                style={{ flex: 1, padding: '0.65rem', fontSize: '0.85rem', borderRadius: '18px', fontWeight: 800, background: 'rgba(255, 255, 255, 0.02)', color: 'rgba(255, 255, 255, 0.75)' }}
              >
                Back
              </button>
              <button
                onClick={handleAddCollectionWords}
                className="glass-button primary animate-scale"
                style={{ flex: 1.5, padding: '0.65rem', fontSize: '0.85rem', borderRadius: '18px', fontWeight: 900, background: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)', color: 'white' }}
              >
                Import
              </button>
            </div>
          </motion.div>
        </div>
      </>
    );
  };

  const renderGuestModeModal = () => {
    return (
      <>
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          exit={{ opacity: 0 }}
          style={{ position: 'absolute', inset: 0, background: lowGraphics ? '#050508' : 'rgba(5, 5, 8, 0.85)', zIndex: 15000, backdropFilter: lowGraphics ? 'none' : 'blur(15px)' }}
        />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 16000, pointerEvents: 'none' }}>
          <motion.div
            initial={{ scale: 0.95, y: 30, opacity: 0 }} 
            animate={{ scale: 1, y: 0, opacity: 1 }} 
            exit={{ scale: 0.95, y: 30, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            style={{
              pointerEvents: 'auto',
              width: '90%', 
              maxWidth: '350px', 
              background: 'linear-gradient(180deg, rgba(245, 158, 11, 0.08) 0%, rgba(8, 9, 11, 0.98) 100%)',
              backdropFilter: lowGraphics ? 'none' : 'blur(30px) saturate(180%)',
              borderRadius: '24px', 
              border: '1px solid rgba(245, 158, 11, 0.2)', 
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.9)',
              display: 'flex', 
              flexDirection: 'column', 
              alignItems: 'center',
              padding: '2rem 1.5rem',
              textAlign: 'center'
            }}
          >
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.25)',
              boxShadow: '0 0 20px rgba(245, 158, 11, 0.15)',
              marginBottom: '1rem'
            }}>
              <ShieldAlert size={26} color="#f59e0b" />
            </div>
            
            <h2 style={{
              fontSize: '1.25rem',
              fontWeight: 950,
              margin: 0,
              color: '#ffffff',
              letterSpacing: '-0.5px'
            }}>
              Guest Mode Active
            </h2>
            
            <p style={{
              color: 'rgba(255, 255, 255, 0.7)',
              fontSize: '0.8rem',
              lineHeight: 1.45,
              marginTop: '0.5rem',
              marginBottom: '1.5rem'
            }}>
              You are currently studying as a guest. Sign up to save your progress permanently and sync across devices!
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
              <button
                onClick={() => {
                  setShowGuestModePopup(false);
                  navigate('/login?auth=1');
                }}
                className="glass-button primary animate-scale"
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: '16px',
                  fontWeight: 900,
                  background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                  borderColor: 'transparent',
                  color: 'white',
                  boxShadow: '0 4px 15px rgba(245, 158, 11, 0.25)'
                }}
              >
                Sign Up Now
              </button>
              
              <button
                onClick={() => {
                  setShowGuestModePopup(false);
                  setIsStudying(true);
                }}
                className="glass-button animate-scale"
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: '16px',
                  fontWeight: 800,
                  background: 'rgba(255, 255, 255, 0.02)',
                  borderColor: 'rgba(255, 255, 255, 0.05)',
                  color: 'rgba(255, 255, 255, 0.6)'
                }}
              >
                Continue as Guest
              </button>
            </div>
          </motion.div>
        </div>
      </>
    );
  };


  const renderToast = () => {
    return (
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -50 }}
            animate={{ opacity: 1, y: 16 }}
            exit={{ opacity: 0, y: -50 }}
            style={{
              position: 'absolute',
              top: 0,
              left: '5%',
              right: '5%',
              zIndex: 99999,
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              backdropFilter: lowGraphics ? 'none' : 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)',
              borderRadius: '16px',
              padding: '0.85rem 1.2rem',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
              color: 'white',
              fontSize: '0.82rem',
              fontWeight: 600
            }}
          >
            <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981' }} />
            <span style={{ flex: 1 }}>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>
    );
  };

  const [rightSwipeCount, setRightSwipeCount] = useState(0);
  const [flickSelection, setFlickSelection] = useState(null);
  const rightSwipeTimeoutRef = useRef(null);

  // Reset flick selection when wordObj changes
  useEffect(() => {
    setRightSwipeCount(0);
    setFlickSelection(null);
    if (rightSwipeTimeoutRef.current) {
      clearTimeout(rightSwipeTimeoutRef.current);
    }
    return () => {
      if (rightSwipeTimeoutRef.current) {
        clearTimeout(rightSwipeTimeoutRef.current);
      }
    };
  }, [wordObj]);

  const handleSpeakWord = () => {
    speakEnglish(wordObj?.word);
  };

  const handleReveal = () => {
    playClickSound();
    setRevealStep(1);

  };


  const handleSrsChoice = (choice) => {
    if (!wordObj) return;
    window.dispatchEvent(new CustomEvent('tutorial-srs-clicked', { detail: choice }));
    
    let durationMs = 1500;
    if (revealTimeRef.current) {
      durationMs = Math.round(performance.now() - revealTimeRef.current);
    }
    revealTimeRef.current = null;
    
    if (choice === 'again') {
      playAgainSound();
    } else {
      playSuccessSound();
    }
    
    // Save FSRS backend calculations
    const isTutorialActive = localStorage.getItem('memeng_tutorial_done') !== 'true' && localStorage.getItem('memeng_tutorial_started') === 'true';
    if (!isTutorialActive) {
      updateWordSrs(wordObj.id, choice, durationMs);
      try {
        const reviewed = Number(localStorage.getItem(masterHintProgressKey) || 0) + 1;
        localStorage.setItem(masterHintProgressKey, String(reviewed));
        if (reviewed >= 3 && localStorage.getItem(masterHintKey) !== 'true') {
          localStorage.setItem(masterHintKey, 'true');
          window.setTimeout(() => setShowMasterHint(true), 450);
        }
      } catch (error) {
        console.warn('Could not save Master hint progress', error);
      }
    }

    setTimeout(() => {
      setRevealStep(0);
      x.set(0); 
      y.set(0);
      setExitDirection(0);

      if (choice === 'again') {
        // Rotate failed cards to the end of the session queue so they practice again
        setSessionQueue(prev => {
          const [current, ...rest] = prev;
          return [...rest, current];
        });
      } else {
        // Prevent splicing the queue or exiting study mode if tutorial is currently active
        // This ensures the tutorial components can transition to the profile page without unmounting mid-animation.
        const isTutorial = localStorage.getItem('memeng_tutorial_done') !== 'true' && localStorage.getItem('memeng_tutorial_started') === 'true';
        setSessionQueue(prev => {
          if (isTutorial) {
            return prev;
          }
          if (prev.length === 0) return prev;
          const [current, ...rest] = prev;
          if (rest.length === 0) {
            setIsStudying(false);
          }
          return rest;
        });
      }
    }, 250);
  };

  const handleDragEnd = (event, info) => {
    const dragX = info.offset.x;
    const dragY = info.offset.y;
    const velocityX = info.velocity.x;
    const velocityY = info.velocity.y;

    const swipeThreshold = 120; 
    const velocityThreshold = 750; 
    const minDistanceForFlick = 40;

    const absX = Math.abs(dragX);
    const absY = Math.abs(dragY);

    if (absX > absY) {
      // Horizontal swipe
      if (dragX < -swipeThreshold || (velocityX < -velocityThreshold && absX > minDistanceForFlick)) {
        // Swipe Left -> AGAIN
        setExitDirection('left');
        setFlickSelection({
          label: 'AGAIN',
          interval: projections.again,
          count: 1
        });
        if (rightSwipeTimeoutRef.current) clearTimeout(rightSwipeTimeoutRef.current);
        rightSwipeTimeoutRef.current = setTimeout(() => {
          handleSrsChoice('again');
        }, 450);
      } else if (dragX > swipeThreshold || (velocityX > velocityThreshold && absX > minDistanceForFlick)) {
        // Swipe Right -> EASY
        setExitDirection('right');
        setFlickSelection({
          label: 'EASY',
          interval: projections.easy,
          count: 4 // Use 4 for Easy indicator
        });
        if (rightSwipeTimeoutRef.current) clearTimeout(rightSwipeTimeoutRef.current);
        rightSwipeTimeoutRef.current = setTimeout(() => {
          handleSrsChoice('easy');
        }, 450);
      }
    } else {
      // Vertical swipe
      if (dragY < -swipeThreshold || (velocityY < -velocityThreshold && absY > minDistanceForFlick)) {
        // Swipe Up -> GOOD (Normal)
        setExitDirection('up');
        setFlickSelection({
          label: 'GOOD',
          interval: projections.normal,
          count: 3 // Use 3 for Good indicator
        });
        if (rightSwipeTimeoutRef.current) clearTimeout(rightSwipeTimeoutRef.current);
        rightSwipeTimeoutRef.current = setTimeout(() => {
          handleSrsChoice('normal');
        }, 450);
      } else if (dragY > swipeThreshold || (velocityY > velocityThreshold && absY > minDistanceForFlick)) {
        // Swipe Down -> HARD
        setExitDirection('down');
        setFlickSelection({
          label: 'HARD',
          interval: projections.hard,
          count: 2 // Use 2 for Hard indicator
        });
        if (rightSwipeTimeoutRef.current) clearTimeout(rightSwipeTimeoutRef.current);
        rightSwipeTimeoutRef.current = setTimeout(() => {
          handleSrsChoice('hard');
        }, 450);
      }
    }
  };

  const formatWaitTime = (dateStr) => {
    if (!dateStr) return 'Unknown';
    const now = new Date();
    const target = new Date(dateStr);
    const diffMs = target - now;
    if (diffMs <= 0) return 'Ready';
    
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 60) return `${diffMins}m`;
    
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h`;
    
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d`;
  };

  const getSrsStats = () => {
    const stats = {
      'Learning': { count: 0, next: null },
      'Hard': { count: 0, next: null },
      'Normal': { count: 0, next: null },
      'Easy': { count: 0, next: null }
    };
    
    vocab.forEach(w => {
      let level = w.srsLevel || 'Learning';
      if (level === 'Super Easy') level = 'Easy';
      if (!stats[level]) stats[level] = { count: 0, next: null };
      stats[level].count++;
      
      const reviewDate = new Date(w.nextReviewDate);
      if (!stats[level].next || reviewDate < stats[level].next) {
        stats[level].next = reviewDate;
      }
    });

    return Object.entries(stats).filter(([k, v]) => v.count > 0).map(([k, v]) => ({
      level: k,
      count: v.count,
      waitTime: formatWaitTime(v.next)
    }));
  };

  // 1. Session Complete / Dashboard
  const dueCount = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date()).length;

  if (isStudying && !wordObj) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'white', gap: '0.5rem' }}>
        <Loader2 className="spin" size={24} />
        <span style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.4)', fontWeight: 600 }}>Loading Study Session…</span>
      </div>
    );
  }


  if (!isStudying || !sessionQueue || sessionQueue.length === 0) {
    return (
      <>
        <div 
          className="scrollable-content" 
          style={{ 
            padding: '65px 1.5rem 1.5rem 1.5rem', 
            display: 'flex', 
            flexDirection: 'column', 
            alignItems: 'center', 
            justifyContent: showStats ? 'flex-start' : 'center', 
            minHeight: '100%', 
            height: showStats ? 'auto' : '100%',
            boxSizing: 'border-box',
            cursor: 'pointer',
            position: 'relative'
          }}
          onClick={() => {
            setShowStats(prev => !prev);
          }}
        >

          {/* Premium Artsy Morphing Ambient Glow in Minimal Mode */}
          {theme === 'theme-1' && !showStats && !lowGraphics && (
            <motion.div 
              animate={{ 
                borderRadius: ['42% 58% 70% 30% / 45% 45% 55% 55%', '70% 30% 52% 48% / 60% 40% 60% 40%', '42% 58% 70% 30% / 45% 45% 55% 55%'],
                rotate: [0, 180, 360]
              }}
              transition={{ 
                repeat: Infinity, 
                duration: 12, 
                ease: 'easeInOut' 
              }}
              style={{
                position: 'absolute',
                width: '320px',
                height: '320px',
                background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.1) 0%, rgba(167, 139, 250, 0.08) 50%, rgba(59, 130, 246, 0.1) 100%)',
                filter: 'blur(80px)',
                pointerEvents: 'none',
                zIndex: 0,
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                transformOrigin: 'center center'
              }} 
            />
          )}
          
          <div style={{ 
            display: 'flex', 
            flexDirection: 'column', 
            alignItems: 'center', 
            justifyContent: 'center',
            flex: showStats ? '0 0 auto' : '1',
            width: '100%',
            margin: showStats ? '1.5rem 0' : 'auto 0',
            position: 'relative'
          }}>
            {/* Glowing Start Button or Check Circle */}
            <AnimatePresence mode="wait">
              {isLiffMode && syncDiagnostics.status === 'syncing' ? (
                <motion.div
                  key="line-deck-sync"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  style={{
                    minHeight: '180px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.75rem',
                    color: 'var(--text-secondary)'
                  }}
                >
                  <Loader2 size={30} className="spin" color="#f97316" />
                  <span style={{ fontSize: '0.82rem', fontWeight: 800 }}>Syncing your LINE words...</span>
                </motion.div>
              ) : dueCount > 0 ? (
                <motion.div
                  key="start-dashboard"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.22 }}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.2rem', marginBottom: '1rem', zIndex: 1, position: 'relative', width: '100%' }}
                >
                  <div style={{ position: 'relative', width: '240px' }}>
                    {/* Unified Glossy Button-Card */}
                    <motion.div
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    onMouseDown={(e) => startPress(e, false)}
                    onMouseUp={(e) => endPress(e, false)}
                    onMouseLeave={(e) => {
                      cancelPress(e);
                      setStartHovered(false);
                    }}
                    onTouchStart={(e) => startPress(e, true)}
                    onTouchEnd={(e) => endPress(e, true)}
                    onTouchCancel={(e) => cancelPress(e)}
                    onMouseEnter={() => setStartHovered(true)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      background: theme === 'theme-3' ? '#ffffff' : (startHovered ? 'linear-gradient(135deg, #f97316 0%, #ef4444 100%)' : 'linear-gradient(135deg, rgba(255, 255, 255, 0.07) 0%, rgba(255, 255, 255, 0.02) 100%)'),
                      border: theme === 'theme-3' ? '1px solid #000000' : '1px solid rgba(255, 255, 255, 0.12)',
                      borderColor: theme === 'theme-3' ? '#000000' : (startHovered ? 'transparent' : 'rgba(255, 255, 255, 0.12)'),
                      boxShadow: theme === 'theme-3'
                        ? 'none'
                        : (startHovered
                          ? '0 25px 50px rgba(239, 68, 68, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.25), inset 0 -1px 0 rgba(0, 0, 0, 0.3), 0 0 30px rgba(239, 68, 68, 0.4)'
                          : '0 20px 40px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.15), inset 0 -1px 0 rgba(0, 0, 0, 0.3)'),
                      borderRadius: theme === 'theme-3' ? '0px' : '24px',
                      padding: '1.5rem 2rem',
                      backdropFilter: (theme === 'theme-3' || lowGraphics) ? 'none' : 'blur(35px)',
                      WebkitBackdropFilter: (theme === 'theme-3' || lowGraphics) ? 'none' : 'blur(35px)',
                      position: 'relative',
                      overflow: 'hidden',
                      width: '240px',
                      textAlign: 'center',
                      cursor: 'pointer',
                      userSelect: 'none',
                      WebkitUserSelect: 'none',
                      transition: 'background 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease'
                    }}
                  >
                    {/* Diagonal Glass Shine Sweep Effect */}
                    {theme !== 'theme-3' && !startHovered && (
                      <motion.div
                        animate={{ x: ['-120%', '240%'] }}
                        transition={{ repeat: Infinity, duration: 4.8, ease: 'linear', repeatDelay: 1.4 }}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '42%',
                          height: '100%',
                          background: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.11) 50%, rgba(255,255,255,0) 100%)',
                          transform: 'skewX(-18deg)',
                          pointerEvents: 'none',
                          zIndex: 2,
                          willChange: 'transform'
                        }}
                      />
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem', margin: '0 0 0.1rem 0' }}>
                      <Play size={16} fill={theme === 'theme-3' ? '#000000' : '#ffffff'} color="transparent" style={{ transform: 'translateY(1px)', opacity: startHovered ? 1 : 0.75, transition: 'opacity 0.2s' }} />
                      <h2 style={{
                        margin: 0,
                        fontSize: '2.5rem',
                        fontWeight: 950,
                        letterSpacing: '-1.5px',
                        background: theme === 'theme-3' ? 'none' : (startHovered ? 'none' : 'linear-gradient(135deg, #ffffff 0%, #cbd5e1 50%, #94a3b8 100%)'),
                        color: theme === 'theme-3' || startHovered ? '#ffffff' : 'transparent',
                        WebkitBackgroundClip: theme === 'theme-3' || startHovered ? 'initial' : 'text',
                        WebkitTextFillColor: theme === 'theme-3' || startHovered ? 'initial' : 'transparent',
                        lineHeight: 1.1
                      }}>
                        {dueCount}
                      </h2>
                    </div>
                    <p style={{
                      fontSize: '0.75rem',
                      color: theme === 'theme-3' ? '#666666' : (startHovered ? '#ffffff' : 'var(--text-secondary)'),
                      fontWeight: 900,
                      textTransform: 'uppercase',
                      letterSpacing: '2px',
                      margin: '4px 0 0 0',
                      transition: 'color 0.2s'
                    }}>
                      {startHovered ? 'starts' : 'cards'}
                    </p>
                  </motion.div>

                  {/* Badge on the top-right corner of the button */}
                  <AnimatePresence>
                    {addedProgress !== null && addedProgress > 0 && (
                      <motion.div
                        key="added-progress"
                        initial={{ opacity: 0, scale: 0.6, y: 10, x: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
                        exit={{ opacity: 0, scale: 0.6, y: -10, x: 10 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                        style={{
                          position: 'absolute',
                          top: '-12px',
                          right: '-12px',
                          padding: '0.35rem 0.75rem',
                          background: 'linear-gradient(135deg, #f97316 0%, #ef4444 100%)',
                          borderRadius: '20px',
                          color: 'white',
                          fontWeight: 900,
                          fontSize: '0.85rem',
                          boxShadow: lowGraphics ? 'none' : '0 8px 18px rgba(239, 68, 68, 0.35)',
                          zIndex: 10,
                          pointerEvents: 'none',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        <motion.span
                          key={addedProgress}
                          initial={{ opacity: 0.72, y: 4, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ duration: 0.12, ease: 'easeOut' }}
                          style={{ display: 'inline-block', willChange: 'transform, opacity' }}
                        >
                          +{addedProgress} words
                        </motion.span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                  {/* Dropdown Menu */}
                  <AnimatePresence>
                    {showStartMenu && renderDropdownMenu()}
                  </AnimatePresence>

                  {/* Real-time Background Importing Indicator */}
                  {isLoadingNewWords && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.65rem', fontSize: '0.72rem', color: '#f97316', fontWeight: 800 }}>
                      <Loader2 size={11} className="spin" />
                      <span>LOADING ADDITIONAL WORDS...</span>
                    </div>
                  )}

                </motion.div>
              ) : (
                <motion.div
                  key="caught-up-dashboard"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.22 }}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.5rem', width: '100%' }}
                >
                  {/* Glowing clickable check mark card */}
                  <motion.div 
                    whileHover={!isLoadingNewWords ? { scale: 1.06, borderColor: '#f97316', boxShadow: '0 0 35px rgba(249, 115, 22, 0.25)' } : {}}
                    whileTap={!isLoadingNewWords ? { scale: 0.94 } : {}}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isLoadingNewWords) {
                        handleStartWithNewWords();
                      }
                    }}
                    style={{
                      padding: '1.25rem',
                      background: theme === 'theme-3' ? '#ffffff' : 'radial-gradient(circle at 50% 0%, rgba(249, 115, 22, 0.1) 0%, rgba(255, 255, 255, 0.015) 100%)',
                      borderRadius: theme === 'theme-3' ? '0px' : '50%',
                      marginBottom: '1rem',
                      border: theme === 'theme-3' ? '1px solid #000000' : '1px solid rgba(249, 115, 22, 0.2)',
                      boxShadow: theme === 'theme-3' ? 'none' : '0 0 35px rgba(255, 255, 255, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: !isLoadingNewWords ? 'pointer' : 'default',
                      position: 'relative',
                      transition: 'border-color 0.3s, box-shadow 0.3s'
                    }}
                  >
                    {isLoadingNewWords && addedProgress === 0 ? (
                      <Loader2 size={36} className="spin" color="#f97316" />
                    ) : (
                      <CheckCircle size={36} color={theme === 'theme-3' ? '#000000' : '#f97316'} style={{ filter: theme === 'theme-3' ? 'none' : 'drop-shadow(0 0 6px rgba(255, 255, 255, 0.35))' }} />
                    )}
                    {!isLoadingNewWords && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.75, y: 4 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        whileHover={{ scale: 1.08 }}
                        style={{
                          position: 'absolute',
                          top: '-8px',
                          right: '-92px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '6px 11px',
                          minWidth: '92px',
                          justifyContent: 'center',
                          borderRadius: '999px',
                          background: '#f97316',
                          color: '#0b0b0f',
                          fontSize: '0.68rem',
                          whiteSpace: 'nowrap',
                          fontWeight: 950,
                          boxShadow: '0 8px 22px rgba(249, 115, 22, 0.35)',
                          border: '1px solid rgba(255, 255, 255, 0.28)',
                          pointerEvents: 'none'
                        }}
                      >
                        <span>Tap + 5 Word</span>
                      </motion.div>
                    )}
                  </motion.div>

                  <h2 style={{ color: theme === 'theme-3' ? '#000000' : 'white', marginBottom: '0.2rem', fontSize: '1.4rem', fontWeight: 900, letterSpacing: '-0.5px' }}>All caught up!</h2>
                  <p style={{ color: 'var(--text-secondary)', margin: '0 0 0.5rem 0', fontSize: '0.85rem' }}>You've reviewed all cards for today.</p>

                </motion.div>
              )}
            </AnimatePresence>


            {!showStats && (
              <motion.div 
                animate={{ backgroundPosition: ['200% 0%', '-200% 0%'] }}
                transition={{ repeat: Infinity, duration: 3.5, ease: 'linear' }}
                style={{
                  marginTop: '3.5rem',
                  fontSize: '0.75rem',
                  fontWeight: 950,
                  backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.9) 50%, rgba(255,255,255,0.2) 100%)',
                  backgroundSize: '200% 100%',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  letterSpacing: '0.45em',
                  zIndex: 1,
                  pointerEvents: 'none'
                }}
              >
                <span>•</span>
                <span>TAP</span>
                <span style={{ letterSpacing: 'normal' }}>•</span>
              </motion.div>
            )}
          </div>

          <AnimatePresence>
            {showStats && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                transition={{ duration: 0.3 }}
                style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
              >
                {/* Minimal overview metrics row */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', width: '100%', marginBottom: '1.25rem' }}>
                  <motion.div 
                    whileTap={{ scale: 0.97 }}
                    whileHover={{ scale: 1.03 }}
                    onMouseEnter={() => setTotalHovered(true)}
                    onMouseLeave={() => setTotalHovered(false)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedStatus('Total');
                    }}
                    className="glass-panel" 
                    style={{ 
                      padding: '0.9rem 0.5rem', 
                      background: theme === 'theme-3'
                        ? (totalHovered ? '#f5f5f5' : '#ffffff')
                        : (totalHovered ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.015)'), 
                      border: theme === 'theme-3'
                        ? '1px solid #000000'
                        : (totalHovered ? '1px solid rgba(255, 255, 255, 0.45)' : '1px solid rgba(255, 255, 255, 0.04)'), 
                      borderRadius: theme === 'theme-3' ? '0px' : '18px', 
                      textAlign: 'center',
                      cursor: 'pointer',
                      boxShadow: theme === 'theme-3' ? 'none' : (totalHovered ? '0 0 20px rgba(255, 255, 255, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.05)' : 'none'),
                      transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
                    }}
                  >
                    <span style={{ 
                      display: 'block', 
                      fontSize: '1.25rem', 
                      fontWeight: 900, 
                      color: theme === 'theme-3'
                        ? '#000000'
                        : (totalHovered ? '#ffffff' : '#f8fafc'), 
                      transition: 'color 0.2s' 
                    }}>
                      {vocab.length}
                    </span>
                    <span style={{ 
                      fontSize: '0.62rem', 
                      color: theme === 'theme-3'
                        ? '#666666'
                        : (totalHovered ? 'rgba(255, 255, 255, 0.8)' : 'var(--text-secondary)'), 
                      textTransform: 'uppercase', 
                      fontWeight: 800, 
                      letterSpacing: '0.5px', 
                      transition: 'color 0.2s' 
                    }}>
                      Total Words
                    </span>
                  </motion.div>

                  <motion.div 
                    whileTap={{ scale: 0.97 }}
                    whileHover={{ scale: 1.03 }}
                    onMouseEnter={() => setDueHovered(true)}
                    onMouseLeave={() => setDueHovered(false)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedStatus('Due');
                    }}
                    className="glass-panel" 
                    style={{ 
                      padding: '0.9rem 0.5rem', 
                      background: theme === 'theme-3'
                        ? (dueHovered ? '#f5f5f5' : '#ffffff')
                        : (dueHovered ? 'rgba(234, 179, 8, 0.08)' : 'rgba(255, 255, 255, 0.015)'), 
                      border: theme === 'theme-3'
                        ? '1px solid #000000'
                        : (dueHovered ? '1px solid #eab308' : '1px solid rgba(255, 255, 255, 0.04)'), 
                      borderRadius: theme === 'theme-3' ? '0px' : '18px', 
                      textAlign: 'center',
                      cursor: 'pointer',
                      boxShadow: theme === 'theme-3' ? 'none' : (dueHovered ? '0 0 20px rgba(234, 179, 8, 0.25), inset 0 1px 0 rgba(234, 179, 8, 0.1)' : 'none'),
                      transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
                    }}
                  >
                    <span style={{ 
                      display: 'block', 
                      fontSize: '1.25rem', 
                      fontWeight: 900, 
                      color: theme === 'theme-3'
                        ? '#000000'
                        : (dueHovered ? '#eab308' : '#ffffff'), 
                      transition: 'color 0.2s' 
                    }}>
                      {vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date()).length}
                    </span>
                    <span style={{ 
                      fontSize: '0.62rem', 
                      color: theme === 'theme-3'
                        ? '#666666'
                        : (dueHovered ? 'rgba(234, 179, 8, 0.8)' : 'var(--text-secondary)'), 
                      textTransform: 'uppercase', 
                      fontWeight: 800, 
                      letterSpacing: '0.5px', 
                      transition: 'color 0.2s' 
                    }}>
                      Due Cards
                    </span>
                  </motion.div>
                </div>

                {/* Detailed color-coded SRS overview */}
                <div 
                  className="glass-panel" 
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedStatus('Mastered');
                  }}
                  onMouseEnter={(e) => {
                    if (theme !== 'theme-3') {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                      e.currentTarget.style.borderColor = 'rgba(234, 179, 8, 0.25)';
                      e.currentTarget.style.boxShadow = '0 0 15px rgba(234, 179, 8, 0.08)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (theme !== 'theme-3') {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.01)';
                      e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)';
                      e.currentTarget.style.boxShadow = 'none';
                    }
                  }}
                  style={{ 
                    width: '100%', 
                    padding: '1.25rem', 
                    textAlign: 'left', 
                    background: theme === 'theme-3' ? '#ffffff' : 'rgba(255,255,255,0.01)', 
                    border: theme === 'theme-3' ? '1px solid #000000' : '1px solid rgba(255,255,255,0.05)', 
                    borderRadius: theme === 'theme-3' ? '0px' : '24px',
                    cursor: 'pointer',
                    transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
                  }}
                >
                  {(() => {
                    const mCount = vocab.filter(w => w.srsLevel === 'Mastered').length;
                    const tot = vocab.length;
                    const pct = Math.round((mCount / (tot || 1)) * 100);
                    const dueCount = vocab.filter(w => w.srsLevel !== 'Mastered' && new Date(w.nextReviewDate) <= new Date()).length;

                    return (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
                          <h3 style={{ 
                            margin: 0, 
                            fontSize: '0.9rem', 
                            color: 'white', 
                            display: 'flex', 
                            alignItems: 'center', 
                            gap: '0.4rem', 
                            fontWeight: 800 
                          }}>
                            <Activity size={15} color="#cbd5e1" style={{ opacity: 0.8 }} />
                            <span>Deck Mastery</span>
                          </h3>
                          <span style={{ fontSize: '1.15rem', fontWeight: 950, color: '#ffffff', letterSpacing: '-0.3px' }}>
                            {pct}%
                          </span>
                        </div>

                        {/* Thin Premium Tech-Indigo Gradient Progress Bar */}
                        <div style={{
                          height: '6px',
                          borderRadius: '3px',
                          background: 'rgba(255, 255, 255, 0.04)',
                          overflow: 'hidden',
                          width: '100%',
                          marginBottom: '0.85rem',
                          border: '1px solid rgba(255,255,255,0.01)'
                        }}>
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.8, ease: 'easeOut' }}
                            style={{
                              height: '100%',
                              background: 'linear-gradient(90deg, #22d3ee 0%, #3b82f6 50%, #6366f1 100%)',
                              boxShadow: '0 0 10px rgba(34, 211, 238, 0.35)'
                            }}
                          />
                        </div>

                        {/* Minimal Text Legend with Deck and Mastered */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'rgba(255,255,255,0.45)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                          <span>Deck: <span style={{ color: 'white', fontWeight: 900 }}>{tot}</span></span>
                          <span style={{ color: 'rgba(255,255,255,0.12)' }}>|</span>
                          <span>Mastered: <span style={{ color: 'white', fontWeight: 900 }}>{mCount}</span></span>
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Grid of 4 FSRS Stage Buttons */}
                {(() => {
                  const lCount = vocab.filter(w => w.srsLevel === 'Learning').length;
                  const hCount = vocab.filter(w => w.srsLevel === 'Hard').length;
                  const nCount = vocab.filter(w => w.srsLevel === 'Normal').length;
                  const eCount = vocab.filter(w => w.srsLevel === 'Easy' || w.srsLevel === 'Super Easy').length;

                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', width: '100%', marginTop: '0.85rem' }}>
                      {[
                        { id: 'Learning', label: 'Learning', count: lCount, color: '#64748b' },
                        { id: 'Hard', label: 'Hard', count: hCount, color: '#ef4444' },
                        { id: 'Normal', label: 'Normal', count: nCount, color: '#10b981' },
                        { id: 'Easy', label: 'Easy', count: eCount, color: '#3b82f6' }
                      ].map((stage) => (
                        <motion.div
                          key={stage.id}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedStatus(stage.id);
                          }}
                          style={{
                            background: 'rgba(255, 255, 255, 0.015)',
                            border: '1px solid rgba(255, 255, 255, 0.04)',
                            borderRadius: '16px',
                            padding: '0.85rem 1rem',
                            textAlign: 'center',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.15rem',
                            boxShadow: '0 4px 15px rgba(0, 0, 0, 0.15)',
                            transition: 'background 0.2s, border-color 0.2s'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                            e.currentTarget.style.borderColor = stage.color + '40';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.015)';
                            e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.04)';
                          }}
                        >
                          <span style={{ fontSize: '0.58rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.8px', color: 'rgba(255, 255, 255, 0.4)' }}>
                            {stage.label}
                          </span>
                          <span style={{ fontSize: '1.25rem', fontWeight: 950, color: '#ffffff' }}>
                            {stage.count}
                          </span>
                        </motion.div>
                      ))}
                    </div>
                  );
                })()}


              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {renderStatusModal()}
        {renderWordTooltip()}
        {renderToast()}
        {renderConfirmModal()}
        <AnimatePresence>
          {unlockedWords.length > 0 && renderUnlockedModal()}
          {showInterestingModal && renderInterestingWordsModal()}
          {showCollectionChoice && renderCollectionChoiceModal()}
          {showCollectionImport && renderCollectionImportModal()}
          {showGuestModePopup && renderGuestModeModal()}
        </AnimatePresence>
      </>
    );
  }

  // 2. Card Study Layout
  return (
    <div className="scrollable-content" style={{ padding: '0', display: 'flex', flexDirection: 'column', position: 'relative', overflowX: 'hidden', height: '100%' }}>
      
      {/* Outer container forced to full height */}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', zIndex: 40 }}>



        {/* Flick Selection Overlay */}
        <AnimatePresence>
          {flickSelection && (
            <div style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 200,
              pointerEvents: 'none'
            }}>
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                style={{
                  background: 'rgba(15, 18, 24, 0.95)',
                  border: `2px solid ${
                    flickSelection.label === 'MASTERED' ? '#eab308' :
                    flickSelection.label === 'EASY' ? '#3b82f6' : 
                    flickSelection.label === 'GOOD' ? '#10b981' : 
                    flickSelection.label === 'HARD' ? '#f97316' : '#ef4444'
                  }`,
                  borderRadius: '24px',
                  padding: '1.25rem 2.2rem',
                  textAlign: 'center',
                  boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.25rem'
                }}
              >
                <span style={{ fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(255,255,255,0.4)', fontWeight: 800 }}>
                  {flickSelection.label === 'MASTERED' ? 'Deck Status' : 'Flick Rating'}
                </span>
                <div style={{ 
                  fontSize: '2rem', 
                  fontWeight: 950, 
                  color: 
                    flickSelection.label === 'MASTERED' ? '#eab308' :
                    flickSelection.label === 'EASY' ? '#3b82f6' : 
                    flickSelection.label === 'GOOD' ? '#10b981' : 
                    flickSelection.label === 'HARD' ? '#f97316' : '#ef4444',
                  lineHeight: 1
                }}>
                  {flickSelection.label}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.8)', fontWeight: 600 }}>
                  Interval: {flickSelection.interval}
                </div>
                <div style={{ display: 'flex', gap: '6px', justifyContent: 'center', marginTop: '0.65rem' }}>
                  {[1, 2, 3, 4].map(i => (
                    <div 
                      key={i} 
                      style={{ 
                        width: '8px', 
                        height: '8px', 
                        borderRadius: '50%', 
                        background: i <= flickSelection.count ? (
                          flickSelection.label === 'MASTERED' ? '#eab308' :
                          flickSelection.label === 'EASY' ? '#3b82f6' : 
                          flickSelection.label === 'GOOD' ? '#10b981' : 
                          flickSelection.label === 'HARD' ? '#f97316' : '#ef4444'
                        ) : 'rgba(255,255,255,0.15)',
                        boxShadow: i <= flickSelection.count ? `0 0 8px ${
                          flickSelection.label === 'MASTERED' ? '#eab308' :
                          flickSelection.label === 'EASY' ? '#3b82f6' : 
                          flickSelection.label === 'GOOD' ? '#10b981' : 
                          flickSelection.label === 'HARD' ? '#f97316' : '#ef4444'
                        }` : 'none',
                        transition: 'all 0.2s ease'
                      }} 
                    />
                  ))}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Swipe Gestures HUD Overlay */}
        {tutorialStep === 10 && (
          <div style={{
            position: 'absolute',
            inset: 0,
            zIndex: 90,
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '24px 20px',
          }}>
            {/* UP: Good/Normal */}
            <div style={{ display: 'flex', justifyContent: 'center', width: '100%', marginTop: '125px' }}>
              <motion.div
                animate={{ y: [-4, 2, -4] }}
                transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <PremiumFingerPointer direction="up" scale={0.7} />
                <span style={{ fontSize: '0.62rem', fontWeight: 900, color: '#10b981', letterSpacing: '1px', textTransform: 'uppercase', textShadow: '0 0 8px rgba(16,185,129,0.5)', marginTop: '2px' }}>↑ GOOD (Normal)</span>
              </motion.div>
            </div>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flex: 1, padding: '0 4px', zIndex: 91 }}>
              {/* LEFT: Again */}
              <motion.div
                animate={{ x: [-4, 2, -4] }}
                transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <PremiumFingerPointer direction="left" scale={0.7} />
                <span style={{ fontSize: '0.62rem', fontWeight: 900, color: '#ef4444', letterSpacing: '1px', textTransform: 'uppercase', textShadow: '0 0 8px rgba(239,68,68,0.5)', marginTop: '2px' }}>← AGAIN</span>
              </motion.div>
              
              {/* RIGHT: Easy */}
              <motion.div
                animate={{ x: [4, -2, 4] }}
                transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <PremiumFingerPointer direction="right" scale={0.7} />
                <span style={{ fontSize: '0.62rem', fontWeight: 900, color: '#3b82f6', letterSpacing: '1px', textTransform: 'uppercase', textShadow: '0 0 8px rgba(59,130,246,0.5)', marginTop: '2px' }}>EASY →</span>
              </motion.div>
            </div>
            
            {/* DOWN: Hard */}
            <div style={{ display: 'flex', justifyContent: 'center', width: '100%', marginBottom: '175px' }}>
              <motion.div
                animate={{ y: [4, -2, 4] }}
                transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <PremiumFingerPointer direction="down" scale={0.7} />
                <span style={{ fontSize: '0.62rem', fontWeight: 900, color: '#f97316', letterSpacing: '1px', textTransform: 'uppercase', textShadow: '0 0 8px rgba(249,115,22,0.5)', marginTop: '2px' }}>↓ HARD</span>
              </motion.div>
            </div>
          </div>
        )}

        <motion.div
          key={wordObj.id}
          id="tutorial-flashcard-card"
          className="snap-card"
          initial={{ opacity: 0, y: 20 }}
          animate={tutorialStep === 10 ? {
            x: [0, 135, 0, -135, 0, 0, 0, 0, 0],
            y: [0, 0, 0, 0, 0, -135, 0, 135, 0],
            rotate: [0, 9, 0, -9, 0, 0, 0, 0, 0],
            opacity: 1,
            transition: { repeat: Infinity, duration: 4.2, ease: 'easeInOut', repeatDelay: 0.6 }
          } : { opacity: 1, y: 0 }}
          exit={{ 
            x: exitDirection === 'left' ? -1000 : (exitDirection === 'right' ? 1000 : 0), 
            y: exitDirection === 'up' ? -1000 : (exitDirection === 'down' ? 1000 : 0), 
            opacity: 0, 
            transition: { duration: 0.25 } 
          }}
          drag={tutorialStep === 10 ? false : true}
          dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
          dragSnapToOrigin={true}
          dragElastic={0.7}
          dragTransition={{ bounceStiffness: 600, bounceDamping: 30 }}
          onPointerDown={startMasterPress}
          onPointerUp={clearMasterPress}
          onPointerCancel={clearMasterPress}
          onPointerLeave={clearMasterPress}
          onDragStart={() => { clearMasterPress(); startDragSound(); }}
          onDrag={(event, info) => {
            const distance = Math.sqrt(info.offset.x * info.offset.x + info.offset.y * info.offset.y);
            updateDragSound(distance);
          }}
          onDragEnd={(event, info) => {
            stopDragSound();
            handleDragEnd(event, info);
          }}
          onTap={(event, info) => {
            const target = event.target;
            if (target && (
              target.closest('button') || 
              target.closest('a') || 
              target.closest('svg') || 
              target.closest('[role="button"]') ||
              target.closest('label') ||
              target.closest('input')
            )) {
              return;
            }
            if (revealStep === 0) {
              setRevealStep(1);
              window.dispatchEvent(new Event('tutorial-card-revealed'));
            } else if (revealStep === 1) {
              setRevealStep(2);
            } else if (revealStep === 2) {
              setRevealStep(3);
            } else if (revealStep === 3) {
              setRevealStep(4);
              window.dispatchEvent(new Event('tutorial-card-fully-revealed'));
            }
          }}
          style={{
            x,
            y,
            rotate,
            display: 'flex',
            flexDirection: 'column',
            position: 'absolute',
            inset: 0,
            cursor: 'grab',
            touchAction: 'none',
            background: '#08090b',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            KhtmlUserSelect: 'none',
            MozUserSelect: 'none',
            msUserSelect: 'none',
            WebkitUserDrag: 'none'
          }}
        >
          {/* Swipe feedback overlays */}
          <motion.div style={{ position: 'absolute', inset: 0, background: '#ef4444', opacity: overlayRed, zIndex: 50, pointerEvents: 'none', mixBlendMode: 'overlay' }} />
          <motion.div style={{ position: 'absolute', inset: 0, background: '#f97316', opacity: overlayOrange, zIndex: 50, pointerEvents: 'none', mixBlendMode: 'overlay' }} />
          <motion.div style={{ position: 'absolute', inset: 0, background: '#10b981', opacity: overlayGreen, zIndex: 50, pointerEvents: 'none', mixBlendMode: 'overlay' }} />
          <motion.div style={{ position: 'absolute', inset: 0, background: '#3b82f6', opacity: overlayBlue, zIndex: 50, pointerEvents: 'none', mixBlendMode: 'overlay' }} />

          {/* Dynamic Stamps */}
          <motion.div
            style={{ 
              position: 'absolute', top: 70, right: 35, opacity: stampAgainOpacity, rotate: 12, zIndex: 60, pointerEvents: 'none', 
              border: '4px solid #ef4444', borderRadius: '12px', padding: '0.4rem 0.8rem', color: '#ef4444', fontWeight: 900, fontSize: '1.3rem', 
              textTransform: 'uppercase', background: 'rgba(10,8,20,0.9)', display: 'flex', gap: '6px', alignItems: 'center', boxShadow: '0 8px 25px rgba(239,68,68,0.25)'
            }}
          >
            AGAIN ({projections.again})
          </motion.div>

          <motion.div
            style={{ 
              position: 'absolute', top: 70, left: 35, opacity: stampHardOpacity, rotate: -12, zIndex: 60, pointerEvents: 'none', 
              border: '4px solid #f97316', borderRadius: '12px', padding: '0.4rem 0.8rem', color: '#f97316', fontWeight: 900, fontSize: '1.3rem', 
              textTransform: 'uppercase', background: 'rgba(10,8,20,0.9)', display: 'flex', gap: '6px', alignItems: 'center', boxShadow: '0 8px 25px rgba(249,115,22,0.25)'
            }}
          >
            HARD ({projections.hard})
          </motion.div>

          <motion.div
            style={{ 
              position: 'absolute', top: 70, left: 35, opacity: stampGoodOpacity, rotate: -12, zIndex: 60, pointerEvents: 'none', 
              border: '4px solid #10b981', borderRadius: '12px', padding: '0.4rem 0.8rem', color: '#10b981', fontWeight: 900, fontSize: '1.3rem', 
              textTransform: 'uppercase', background: 'rgba(10,8,20,0.9)', display: 'flex', gap: '6px', alignItems: 'center', boxShadow: '0 8px 25px rgba(16,185,129,0.25)'
            }}
          >
            GOOD ({projections.normal})
          </motion.div>

          <motion.div
            style={{ 
              position: 'absolute', top: 70, left: 35, opacity: stampEasyOpacity, rotate: -12, zIndex: 60, pointerEvents: 'none', 
              border: '4px solid #3b82f6', borderRadius: '12px', padding: '0.4rem 0.8rem', color: '#3b82f6', fontWeight: 900, fontSize: '1.3rem', 
              textTransform: 'uppercase', background: 'rgba(10,8,20,0.9)', display: 'flex', gap: '6px', alignItems: 'center', boxShadow: '0 8px 25px rgba(59,130,246,0.25)'
            }}
          >
            EASY ({projections.easy})
          </motion.div>

          {/* Swipe finger pointer demo inside snap-card */}
          {tutorialStep === 10 && (
            <div style={{
              position: 'absolute',
              left: '50%',
              top: '55%',
              transform: 'translate(-50%, -50%)',
              zIndex: 99,
              pointerEvents: 'none'
            }}>
              <PremiumFingerPointer direction="up" scale={1.1} />
            </div>
          )}

          {isMasterHolding && (
            <div style={{
              position: 'absolute',
              inset: 0,
              background: 'radial-gradient(circle, rgba(212, 175, 55, 0.15) 0%, rgba(8, 9, 11, 0.75) 80%)',
              border: '3px solid rgba(212, 175, 55, 0.5)',
              borderRadius: '24px',
              zIndex: 100,
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              animation: 'masterGlow 0.75s linear forwards'
            }}>
              <style>{`
                @keyframes masterGlow {
                  0% { opacity: 0.1; transform: scale(0.98); box-shadow: inset 0 0 10px rgba(212, 175, 55, 0.1); }
                  50% { opacity: 0.7; box-shadow: inset 0 0 30px rgba(212, 175, 55, 0.4); }
                  100% { opacity: 1; transform: scale(1); box-shadow: inset 0 0 50px rgba(212, 175, 55, 0.8), 0 0 30px rgba(212, 175, 55, 0.3); }
                }
                @keyframes spin {
                  0% { transform: rotate(0deg); }
                  100% { transform: rotate(360deg); }
                }
              `}</style>
              {/* Spinning gold loader */}
              <div style={{
                width: '60px',
                height: '60px',
                borderRadius: '50%',
                border: '4px solid rgba(212, 175, 55, 0.1)',
                borderTop: '4px solid #eab308',
                animation: 'spin 0.8s linear infinite',
                marginBottom: '1rem',
                boxShadow: '0 0 15px rgba(234, 179, 8, 0.3)'
              }} />
              <span style={{ fontSize: '1rem', color: '#eab308', fontWeight: 900, letterSpacing: '0.8px', textTransform: 'uppercase', textShadow: '0 2px 10px rgba(234, 179, 8, 0.4)' }}>
                Holding to Master
              </span>
              <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', marginTop: '0.25rem' }}>
                Keep pressing for 2.5 seconds
              </span>
            </div>
          )}

          {/* Card body container */}
          {richCardData ? (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, height: '100%', position: 'relative', overflow: 'hidden' }}>
              {/* Stock Photo — FIXED 220px, never shrinks */}
              <div style={{ padding: '0 1rem', marginTop: '20px', flexShrink: 0, height: '220px', zIndex: 20, overflow: 'hidden' }}>
                <div 
                  onMouseEnter={() => setIsImageHovered(true)}
                  onMouseLeave={() => setIsImageHovered(false)}
                  onClick={() => setIsImageHovered(prev => !prev)}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{ position: 'relative', borderRadius: '16px', overflow: 'hidden', height: '100%', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255, 255, 255, 0.05)', cursor: 'pointer', WebkitTouchCallout: 'none', userSelect: 'none' }}
                >
                  
                  {/* Floating Action Buttons Overlay (Regenerate & Save) */}
                  {/* Floating Action Buttons Overlay (2x2 Grid on Left) */}
                  <div 
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    style={{ 
                      position: 'absolute', 
                      top: '10px', 
                      left: '10px', 
                      display: 'grid', 
                      gridTemplateColumns: 'repeat(2, 32px)',
                      gap: '6px', 
                      zIndex: 30,
                      opacity: 1,
                      pointerEvents: 'auto',
                      transition: 'opacity 0.22s cubic-bezier(0.4, 0, 0.2, 1)'
                    }}
                  >
                    {/* Regenerate Button */}
                    <motion.button
                      whileHover={{ 
                        scale: 1.15, 
                        background: 'rgba(255, 255, 255, 0.15)', 
                        borderColor: 'rgba(255, 255, 255, 0.3)',
                        color: 'white',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                        backdropFilter: lowGraphics ? 'none' : 'blur(8px)',
                        WebkitBackdropFilter: 'blur(8px)'
                      }}
                      whileTap={{ scale: 0.92 }}
                      onClick={handleRegenerateImage}
                      disabled={isRegenerating}
                      title="Regenerate Image"
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        background: 'rgba(15, 18, 24, 0.65)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'rgba(255, 255, 255, 0.7)',
                        cursor: 'pointer',
                        outline: 'none',
                        transition: lowGraphics ? 'none' : 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
                      }}
                    >
                      <RotateCw size={14} className={isRegenerating ? "spin" : ""} />
                    </motion.button>

                    {/* Search Prompt Button */}
                    <motion.button
                      whileHover={{ 
                        scale: 1.15, 
                        background: 'rgba(255, 255, 255, 0.15)', 
                        borderColor: 'rgba(255, 255, 255, 0.3)',
                        color: 'white',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                        backdropFilter: lowGraphics ? 'none' : 'blur(8px)',
                        WebkitBackdropFilter: 'blur(8px)'
                      }}
                      whileTap={{ scale: 0.92 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowCustomImageOptions(prev => !prev);
                      }}
                      title="Search by Keyword"
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        background: 'rgba(15, 18, 24, 0.65)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'rgba(255, 255, 255, 0.7)',
                        cursor: 'pointer',
                        outline: 'none',
                        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
                      }}
                    >
                      <Search size={14} />
                    </motion.button>

                    {/* Direct Upload Button */}
                    <motion.label
                      whileHover={{ 
                        scale: 1.15, 
                        background: 'rgba(255, 255, 255, 0.15)', 
                        borderColor: 'rgba(255, 255, 255, 0.3)',
                        color: 'white',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                        backdropFilter: lowGraphics ? 'none' : 'blur(8px)',
                        WebkitBackdropFilter: 'blur(8px)'
                      }}
                      whileTap={{ scale: 0.92 }}
                      title="Upload Custom Image"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        background: 'rgba(15, 18, 24, 0.65)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'rgba(255, 255, 255, 0.7)',
                        cursor: 'pointer',
                        outline: 'none',
                        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                        position: 'relative'
                      }}
                    >
                      <Upload size={14} />
                      <input 
                        type="file" 
                        accept="image/*" 
                        onChange={(e) => {
                          if (e.target.files?.[0]) {
                            handleCustomImageUpload(e.target.files[0]);
                          }
                        }}
                        style={{ display: 'none' }} 
                      />
                    </motion.label>

                    {/* Save Button */}
                    <motion.button
                      whileHover={{ 
                        scale: 1.15, 
                        background: 'rgba(255, 255, 255, 0.15)', 
                        borderColor: 'rgba(255, 255, 255, 0.3)',
                        color: 'white',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                        backdropFilter: lowGraphics ? 'none' : 'blur(8px)',
                        WebkitBackdropFilter: 'blur(8px)'
                      }}
                      whileTap={{ scale: 0.92 }}
                      onClick={handleToggleSaveImage}
                      title={wordObj.isImageSaved ? "Unsave Image" : "Save Image"}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        background: wordObj.isImageSaved ? 'rgba(255, 255, 255, 0.35)' : 'rgba(15, 18, 24, 0.65)',
                        border: wordObj.isImageSaved ? '1px solid rgba(255, 255, 255, 0.45)' : '1px solid rgba(255, 255, 255, 0.15)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'white',
                        cursor: 'pointer',
                        outline: 'none',
                        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
                      }}
                    >
                      <Bookmark size={14} fill={wordObj.isImageSaved ? 'white' : 'none'} color={wordObj.isImageSaved ? 'transparent' : 'white'} />
                    </motion.button>
                  </div>

                  {/* Loading overlay for image generation */}
                  {isRegenerating && (
                    <div style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'rgba(10, 12, 17, 0.75)',
                      backdropFilter: lowGraphics ? 'none' : 'blur(6px)',
                      WebkitBackdropFilter: 'blur(6px)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      zIndex: 25,
                      borderRadius: '16px',
                      gap: '0.5rem'
                    }}>
                      <Loader2 
                        size={28} 
                        className="spin" 
                        color="white" 
                        style={{ opacity: 0.85 }} 
                      />
                      <span style={{ 
                        fontSize: '0.62rem', 
                        color: 'rgba(255, 255, 255, 0.75)', 
                        fontWeight: 800, 
                        textTransform: 'uppercase', 
                        letterSpacing: '0.5px' 
                      }}>
                        Generating...
                      </span>
                    </div>
                  )}

                  {activeReviewImageUrl ? (
                    <img 
                      src={cleanMediaUrl(activeReviewImageUrl)} 
                      alt="visual context" 
                      draggable="false"
                      onContextMenu={(e) => e.preventDefault()}
                      onDragStart={(e) => e.preventDefault()}
                      style={{ 
                        width: '100%', 
                        height: '100%', 
                        objectFit: 'cover',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                        pointerEvents: 'none',
                        WebkitUserDrag: 'none'
                      }} 
                    />
                  ) : (
                    <SafeImage 
                      keyword={wordObj.word} 
                      alt="placeholder" 
                      style={{ 
                        width: '100%', 
                        height: '100%', 
                        objectFit: 'cover',
                        userSelect: 'none',
                        pointerEvents: 'none',
                        WebkitUserDrag: 'none'
                      }} 
                    />
                  )}

                  {/* Sleek bottom overlay for custom keyword search */}
                  {showCustomImageOptions && (
                    <div 
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: 'absolute',
                        bottom: '10px',
                        left: '10px',
                        right: '10px',
                        background: 'rgba(15, 18, 24, 0.85)',
                        backdropFilter: lowGraphics ? 'none' : 'blur(12px)',
                        WebkitBackdropFilter: 'blur(12px)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '12px',
                        padding: '8px',
                        display: 'flex',
                        gap: '6px',
                        alignItems: 'center',
                        zIndex: 40,
                      }}
                    >
                      <input 
                        type="text" 
                        placeholder="Search image..."
                        id="custom-kw-purge"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            handleCustomKeywordSearch(e.target.value);
                            setShowCustomImageOptions(false);
                          }
                        }}
                        style={{
                          flex: 1,
                          background: 'rgba(255,255,255,0.06)',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '6px 10px',
                          color: 'white',
                          fontSize: '0.8rem',
                          outline: 'none'
                        }}
                      />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const val = document.getElementById("custom-kw-purge")?.value;
                          if (val) {
                            handleCustomKeywordSearch(val);
                            setShowCustomImageOptions(false);
                          }
                        }}
                        className="glass-button animate-scale"
                        style={{
                          padding: '6px 12px',
                          borderRadius: '8px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          background: 'rgba(234, 179, 8, 0.2)',
                          borderColor: 'rgba(234, 179, 8, 0.4)',
                          color: '#eab308',
                          cursor: 'pointer'
                        }}
                      >
                        Search
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowCustomImageOptions(false);
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'rgba(255,255,255,0.4)',
                          cursor: 'pointer',
                          padding: '4px',
                          display: 'flex',
                          alignItems: 'center'
                        }}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Sentence card — FIXED size, never shrinks */}
              {revealStep >= 3 && (
              <div style={{ flexShrink: 0, zIndex: 20, padding: '0.85rem 1rem 0 1rem' }}>
                <div className="glass-panel" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', justifyContent: 'center', width: '100%', padding: '1rem 1.1rem' }}>
                  <p style={{ 
                    fontSize: sentenceText.length > 90 ? '1.02rem' : (sentenceText.length > 60 ? '1.08rem' : '1.15rem'), 
                    lineHeight: '1.5', color: 'white', fontWeight: 700, margin: 0 
                  }}>
                    {revealStep === 0 ? (
                      richCardData.scenes?.[0] ? maskWord(richCardData.scenes[0].dialogue, wordObj.word) : 'Guess the word: [_____]'
                    ) : (
                      richCardData.scenes?.[0] ? renderInteractiveSentence(richCardData.scenes[0].dialogue, wordObj.word, handleWordClick) : wordObj.word
                    )}
                  </p>
                </div>
              </div>

                            )}

              {/* Content area — swaps in-place via AnimatePresence */}
              <div
                ref={scrollContainerRef}
                className="purge-scroll"
                style={{ 
                  flex: 1, 
                  overflowY: 'auto', 
                  padding: `0.75rem 1rem ${revealStep >= 4 ? '150px' : '20px'} 1rem`,
                  zIndex: 10,
                  position: 'relative',
                  scrollbarWidth: 'none',
                  msOverflowStyle: 'none'
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>

                  {/* Step 0: Reveal Answer button */}
                  {revealStep === 0 && (
                    <div style={{ marginTop: 'auto', paddingBottom: '110px' }}>
                      <button
                        className="glass-button"
                        style={{ 
                          width: '100%', fontSize: '1rem', padding: '0.9rem', borderRadius: '16px', 
                          background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.7)', 
                          fontWeight: 600, border: '1px solid rgba(255,255,255,0.1)', letterSpacing: '0.03em'
                        }}
                        onClick={() => { setRevealStep(1); }}
                      >
                        Reveal Answer
                      </button>
                    </div>
                  )}

                  {/* Step 1 & 2: content area with in-place swap */}
                  {revealStep >= 1 && (
                    <AnimatePresence mode="wait">
                      {revealStep === 1 && (
                        <motion.div
                          key="card1"
                          initial={{ opacity: 0, y: 16 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -16 }}
                          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                          style={{ flex: 1, display: 'flex', flexDirection: 'column', paddingBottom: '12px' }}
                        >
                          {/* English Definition — centered vertically for any length */}
                          <div className="glass-panel" style={{
                            flex: 1,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'center',
                            alignItems: 'center',
                            textAlign: 'center',
                            padding: '1.8rem 1.4rem',
                            background: 'rgba(255,255,255,0.015)',
                            gap: '0.75rem'
                          }}>
                            {/* Word + badges + sound row */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                              <span style={{ fontSize: '1.85rem', fontWeight: 900, color: 'white', letterSpacing: '-0.02em' }}>{wordObj.word}</span>
                              <button onClick={handleSpeakWord} className="glass-button animate-scale" style={{ width: '26px', height: '26px', borderRadius: '50%', padding: 0, background: 'rgba(255,255,255,0.03)', borderColor: 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                                <Volume2 size={11} color="var(--accent-hover)" />
                              </button>
                              <button 
                                onClick={() => {
                                  setConfirmModal({
                                    isOpen: true,
                                    message: `ต้องการลบคำว่า "${wordObj.word}" ออกจาก Deck จริงๆ หรือไม่?`,
                                    onConfirm: () => {
                                      deleteWordFromDeck(wordObj.id);
                                      setSessionQueue(prev => prev.filter(w => w.id !== wordObj.id));
                                      setRevealStep(0);
                                    }
                                  });
                                }}
                                className="glass-button animate-scale"
                                style={{ 
                                  width: '26px', height: '26px', borderRadius: '50%', padding: 0, 
                                  background: 'rgba(239, 68, 68, 0.05)', borderColor: 'rgba(239, 68, 68, 0.15)', 
                                  display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' 
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)';
                                  e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.background = 'rgba(239, 68, 68, 0.05)';
                                  e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.15)';
                                }}
                                title="Delete word from deck"
                              >
                                <Trash2 size={11} color="#ef4444" />
                              </button>
                            </div>
                            {/* Badges */}
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              <span className="badge-neon" style={{ fontSize: '0.62rem' }}>{wordObj.pos || 'n.'}</span>
                              <span className="badge-cyan" style={{ fontSize: '0.62rem' }}>{wordObj.cefrLevel || 'C1'}</span>
                            </div>

                          </div>
                          
                          {/* FSRS Rating Buttons shown only when Thai is revealed in step 2 */}
                        </motion.div>
                      )}

                      {revealStep >= 2 && (
                        <motion.div
                          key="card2"
                          initial={{ opacity: 0, y: 16 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -16 }}
                          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                          style={{ flex: revealStep < 4 ? 1 : 'none', display: 'flex', flexDirection: 'column', gap: '0.55rem', paddingBottom: revealStep >= 4 ? '30px' : 0, minHeight: revealStep < 4 ? '100%' : 'auto' }}
                        >
                          {/* English word focus card */}
                          {revealStep >= 2 && revealStep < 4 && (
                          <div className="glass-panel" style={{
                            flex: 1,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'center',
                            alignItems: 'center',
                            textAlign: 'center',
                            minHeight: '260px',
                            padding: '1.6rem 1.3rem',
                            background: 'rgba(255,255,255,0.018)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            gap: '0.75rem'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                              <span style={{ fontSize: '1.85rem', fontWeight: 900, color: 'white', letterSpacing: '-0.02em' }}>{wordObj.word}</span>
                              <button onClick={handleSpeakWord} className="glass-button animate-scale" style={{ width: '26px', height: '26px', borderRadius: '50%', padding: 0, background: 'rgba(255,255,255,0.03)', borderColor: 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                                <Volume2 size={11} color="var(--accent-hover)" />
                              </button>
                              <button
                                onClick={() => {
                                  setConfirmModal({
                                    isOpen: true,
                                    message: `ต้องการลบคำว่า "${wordObj.word}" ออกจาก Deck จริงๆ หรือไม่?`,
                                    onConfirm: () => {
                                      deleteWordFromDeck(wordObj.id);
                                      setSessionQueue(prev => prev.filter(w => w.id !== wordObj.id));
                                      setRevealStep(0);
                                    }
                                  });
                                }}
                                className="glass-button animate-scale"
                                style={{ width: '26px', height: '26px', borderRadius: '50%', padding: 0, background: 'rgba(239, 68, 68, 0.05)', borderColor: 'rgba(239, 68, 68, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                                title="Delete word from deck"
                              >
                                <Trash2 size={11} color="#ef4444" />
                              </button>
                            </div>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              <span className="badge-neon" style={{ fontSize: '0.62rem' }}>{wordObj.pos || 'n.'}</span>
                              <span className="badge-cyan" style={{ fontSize: '0.62rem' }}>{wordObj.cefrLevel || 'C1'}</span>
                            </div>
                            <div style={{ width: '40px', height: '1px', background: 'rgba(255,255,255,0.1)', borderRadius: '1px' }} />
                            <p style={{ margin: 0, fontSize: '1rem', color: 'rgba(255,255,255,0.85)', lineHeight: 1.55, fontWeight: 400, maxWidth: '340px' }}>
                              {renderInteractiveSentence(richCardData.englishExplanation?.definition, null, handleWordClick)}
                            </p>
                          </div>
                          )}
                          {/* Thai Translation */}
                          {revealStep >= 4 && (
                          <div className="glass-panel" style={{ padding: '0.9rem 1.1rem', background: 'rgba(16, 185, 129, 0.03)', border: '1px solid rgba(16, 185, 129, 0.18)' }}>
                            {richCardData.thaiTranslation && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                                <span className="badge-neon" style={{ fontSize: '0.58rem', background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.25)', color: '#10b981' }}>แปลไทย</span>
                                <span style={{ fontSize: '1.05rem', fontWeight: 800, color: '#10b981' }}>{richCardData.thaiTranslation?.word}</span>
                              </div>
                            )}
                            {richCardData.scenes?.[0] && (
                              <p style={{ margin: 0, fontSize: '0.85rem', color: 'rgba(255,255,255,0.88)', lineHeight: 1.45, fontWeight: 500 }}>
                                {renderHighlightedThaiText(richCardData.scenes[0].meaning, richCardData.thaiTranslation?.word)}
                              </p>
                            )}
                          </div>
                          )}

                          {/* Collocation */}
                          {revealStep >= 4 && richCardData.englishExplanation?.phrase && (
                            <div className="glass-panel" style={{ padding: '0.75rem 1rem', background: 'rgba(255,255,255,0.012)' }}>
                              <span style={{ fontSize: '0.56rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 800, display: 'block', letterSpacing: '0.5px', marginBottom: '0.15rem' }}>Collocation</span>
                              <span style={{ fontSize: '0.9rem', fontWeight: 800, color: 'white' }}>
                                {renderInteractiveSentence(richCardData.englishExplanation?.phrase, null, handleWordClick)}
                              </span>
                              <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.55)', marginLeft: '0.4rem' }}>
                                — {renderInteractiveSentence(richCardData.englishExplanation?.phraseMeaning, null, handleWordClick)}
                              </span>
                            </div>
                          )}

                          {/* Verb Forms (V1, V2, V3) */}
                          {revealStep >= 4 && (() => {
                            let verbForms = undefined;
                            if (richCardData && 'verbForms' in richCardData) {
                              verbForms = richCardData.verbForms;
                            } else {
                              verbForms = getVerbForms(wordObj.word, wordObj.pos);
                            }
                            if (!verbForms || !Array.isArray(verbForms) || verbForms.length < 3) return null;
                            const [v1, v2, v3] = verbForms;
                            return (
                              <div className="glass-panel" style={{ padding: '0.85rem 1.1rem', background: 'rgba(255,255,255,0.012)', border: '1px solid rgba(255, 255, 255, 0.04)', borderRadius: '14px' }}>
                                <span style={{ fontSize: '0.55rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 800, display: 'block', letterSpacing: '0.5px', marginBottom: '0.5rem' }}>
                                  Verb Forms (Tenses)
                                </span>
                                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: '0.82rem' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
                                    <span style={{ fontSize: '0.58rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 800, letterSpacing: '0.2px' }}>V1 (Base)</span>
                                    <span style={{ color: 'white', fontWeight: 900, fontSize: '1.2rem', letterSpacing: '-0.01em' }}>{v1}</span>
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, alignItems: 'center' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'flex-start' }}>
                                      <span style={{ fontSize: '0.58rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 800, letterSpacing: '0.2px' }}>V2 (Past)</span>
                                      <span style={{ color: 'white', fontWeight: 900, fontSize: '1.2rem', letterSpacing: '-0.01em' }}>{v2}</span>
                                    </div>
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, alignItems: 'flex-end' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'flex-start' }}>
                                      <span style={{ fontSize: '0.58rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 800, letterSpacing: '0.2px' }}>V3 (Participle)</span>
                                      <span style={{ color: 'white', fontWeight: 900, fontSize: '1.2rem', letterSpacing: '-0.01em' }}>{v3}</span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  )}

                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, height: '100%', position: 'relative', overflow: 'hidden', justifyContent: 'center', alignItems: 'center', padding: '2rem 2rem 90px 2rem' }}>
              <div className="glass-panel" style={{ width: '100%', padding: '2rem', textAlign: 'center', background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '24px' }}>
                <h2 style={{ fontSize: '2.2rem', color: 'white', margin: '0 0 0.5rem 0', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem' }}>
                  {wordObj.word}
                  {revealStep >= 1 && (
                    <button 
                      onClick={() => {
                        setConfirmModal({
                                    isOpen: true,
                                    message: `ต้องการลบคำว่า "${wordObj.word}" ออกจาก Deck จริงๆ หรือไม่?`,
                                    onConfirm: () => {
                                      deleteWordFromDeck(wordObj.id);
                                      setSessionQueue(prev => prev.filter(w => w.id !== wordObj.id));
                                      setRevealStep(0);
                                    }
                                  });
                      }}
                      className="glass-button animate-scale"
                      style={{ 
                        width: '26px', height: '26px', borderRadius: '50%', padding: 0, 
                        background: 'rgba(239, 68, 68, 0.05)', borderColor: 'rgba(239, 68, 68, 0.15)', 
                        display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' 
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)';
                        e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'rgba(239, 68, 68, 0.05)';
                        e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.15)';
                      }}
                      title="Delete word from deck"
                    >
                      <Trash2 size={12} color="#ef4444" />
                    </button>
                  )}
                </h2>
                <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'center', marginBottom: '2rem' }}>
                  <span className="badge-neon" style={{ fontSize: '0.62rem' }}>{wordObj.pos || 'n.'}</span>
                  <span className="badge-cyan" style={{ fontSize: '0.62rem' }}>{wordObj.cefrLevel || 'C1'}</span>
                </div>
                
                {revealStep === 0 ? (
                  <button
                    className="glass-button primary animate-scale"
                    style={{ width: '100%', padding: '0.9rem', borderRadius: '16px', fontWeight: 800 }}
                    onClick={() => setRevealStep(1)}
                  >
                    Reveal Answer
                  </button>
                ) : (
                  <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    <div style={{ width: '40px', height: '1px', background: 'rgba(255,255,255,0.1)', borderRadius: '1px', margin: '0 auto' }} />
                    <p style={{ color: 'rgba(255,255,255,0.9)', fontSize: '1.15rem', lineHeight: '1.55', margin: 0, fontWeight: 400 }}>
                      {wordObj.meaning}
                    </p>
                    {wordObj.example && (
                      <div style={{ fontStyle: 'italic', color: 'var(--accent-color)', borderLeft: '2px solid var(--accent-color)', paddingLeft: '1rem', textAlign: 'left', marginTop: '0.5rem' }}>
                        "{wordObj.example}"
                      </div>
                    )}
                    
                    {/* FSRS Rating Buttons removed from scroll view and pinned to bottom dock */}
                  </motion.div>
                )}
              </div>
            </div>
          )}
        </motion.div>

        {/* Translucent Apple-style Glassmorphic Rating Dock */}
        <AnimatePresence>
          {revealStep >= 4 && (
            <motion.div
              id="tutorial-srs-buttons"
              initial={{ y: 70, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 70, opacity: 0 }}
              transition={{ type: 'spring', damping: 22, stiffness: 200 }}
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                background: 'linear-gradient(to top, rgba(10, 12, 17, 0.96) 65%, rgba(10, 12, 17, 0.7) 90%, rgba(10, 12, 17, 0.0) 100%)',
                backdropFilter: lowGraphics ? 'none' : 'blur(24px)',
                WebkitBackdropFilter: 'blur(24px)',
                borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                padding: '1.25rem 1rem calc(1.25rem + 65px) 1rem',
                display: 'flex',
                gap: '0.45rem',
                zIndex: 100,
                boxSizing: 'border-box'
              }}
            >
              {/* Easy */}
              <button
                onClick={() => handleSrsChoice('easy')}
                className="glass-button animate-scale"
                style={{
                  flex: 1,
                  height: '52px',
                  borderRadius: '16px',
                  background: 'rgba(96, 165, 250, 0.02)',
                  border: '1px solid rgba(96, 165, 250, 0.12)',
                  borderTop: '3px solid #60a5fa',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '1px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: '0 8px 20px rgba(96, 165, 250, 0.05)'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(96, 165, 250, 0.06)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(96, 165, 250, 0.02)'; }}
              >
                <span style={{ fontSize: '0.8rem', fontWeight: 900, color: '#60a5fa', letterSpacing: '0.3px' }}>Easy</span>
                <span style={{ fontSize: '0.56rem', fontWeight: 700, color: 'rgba(96, 165, 250, 0.65)' }}>{projections.easy}</span>
              </button>

              {/* Normal */}
              <button
                onClick={() => handleSrsChoice('normal')}
                className="glass-button animate-scale"
                style={{
                  flex: 1,
                  height: '52px',
                  borderRadius: '16px',
                  background: 'rgba(16, 185, 129, 0.02)',
                  border: '1px solid rgba(16, 185, 129, 0.12)',
                  borderTop: '3px solid #10b981',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '1px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: '0 8px 20px rgba(16, 185, 129, 0.05)'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(16, 185, 129, 0.06)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(16, 185, 129, 0.02)'; }}
              >
                <span style={{ fontSize: '0.8rem', fontWeight: 900, color: '#10b981', letterSpacing: '0.3px' }}>Normal</span>
                <span style={{ fontSize: '0.56rem', fontWeight: 700, color: 'rgba(16, 185, 129, 0.65)' }}>{projections.normal}</span>
              </button>

              {/* Hard */}
              <button
                onClick={() => handleSrsChoice('hard')}
                className="glass-button animate-scale"
                style={{
                  flex: 1,
                  height: '52px',
                  borderRadius: '16px',
                  background: 'rgba(249, 115, 22, 0.02)',
                  border: '1px solid rgba(249, 115, 22, 0.12)',
                  borderTop: '3px solid #f97316',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '1px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: '0 8px 20px rgba(249, 115, 22, 0.05)'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(249, 115, 22, 0.06)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(249, 115, 22, 0.02)'; }}
              >
                <span style={{ fontSize: '0.8rem', fontWeight: 900, color: '#f97316', letterSpacing: '0.3px' }}>Hard</span>
                <span style={{ fontSize: '0.56rem', fontWeight: 700, color: 'rgba(249, 115, 22, 0.65)' }}>{projections.hard}</span>
              </button>

              {/* Again */}
              <button
                onClick={() => handleSrsChoice('again')}
                className="glass-button animate-scale"
                style={{
                  flex: 1,
                  height: '52px',
                  borderRadius: '16px',
                  background: 'rgba(239, 68, 68, 0.02)',
                  border: '1px solid rgba(239, 68, 68, 0.12)',
                  borderTop: '3px solid #ef4444',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '1px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: '0 8px 20px rgba(239, 68, 68, 0.05)'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(239, 68, 68, 0.06)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(239, 68, 68, 0.02)'; }}
              >
                <span style={{ fontSize: '0.8rem', fontWeight: 900, color: '#ef4444', letterSpacing: '0.3px' }}>Again</span>
                <span style={{ fontSize: '0.56rem', fontWeight: 700, color: 'rgba(239, 68, 68, 0.65)' }}>{projections.again}</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showMasterHint && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{ position: 'absolute', inset: 0, zIndex: 250, background: 'rgba(3, 4, 7, 0.68)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}
            >
              <motion.div
                initial={{ scale: 0.94, y: 14 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.94, y: 14 }}
                style={{ width: '100%', maxWidth: '340px', background: '#121318', border: '1px solid rgba(250, 204, 21, 0.28)', borderRadius: '20px', padding: '1.4rem', textAlign: 'center', boxShadow: '0 20px 50px rgba(0,0,0,0.55)' }}
              >
                <div style={{ width: '44px', height: '44px', borderRadius: '50%', margin: '0 auto 0.75rem', display: 'grid', placeItems: 'center', background: 'rgba(250, 204, 21, 0.12)', border: '1px solid rgba(250, 204, 21, 0.25)' }}>
                  <CheckCircle size={22} color="#facc15" />
                </div>
                <h3 style={{ color: 'white', fontSize: '1.05rem', fontWeight: 900, margin: '0 0 0.45rem' }}>Know a word already?</h3>
                <p style={{ color: 'rgba(255,255,255,0.68)', fontSize: '0.84rem', lineHeight: 1.5, margin: '0 0 1rem' }}>
                  Hold any revealed card for 1 second to move it to Mastered.
                </p>
                <button
                  type="button"
                  onClick={() => setShowMasterHint(false)}
                  className="glass-button animate-scale"
                  style={{ width: '100%', padding: '0.72rem', color: '#facc15', borderColor: 'rgba(250, 204, 21, 0.3)', fontWeight: 850 }}
                >
                  Got it
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Status Word Manager Bottom Drawer */}
        {renderStatusModal()}
        {renderWordTooltip()}
        {renderToast()}
      </div>
      {renderConfirmModal()}
</div>
  );
};

export default Purge;



