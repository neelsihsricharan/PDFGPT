import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthPages } from './components/AuthPages';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { DocumentsView } from './components/DocumentsView';
import { ChatView } from './components/ChatView';
import { FlashcardsView } from './components/FlashcardsView';
import { MindMapsView } from './components/MindMapsView';
import { QuizView } from './components/QuizView';
import { ExamDeadlinesView } from './components/ExamDeadlinesView';
import { DailyLearningView } from './components/DailyLearningView';
import { AnalyticsView } from './components/AnalyticsView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { HandDrawnSpark } from './components/EditorialArt';
import type { NavSection } from './types';

function WorkspaceApp() {
  const { user, loading } = useAuth();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [targetDocId, setTargetDocId] = useState<number | null>(null);
  const [targetConvId, setTargetConvId] = useState<number | null>(null);
  const [targetQuizTopic, setTargetQuizTopic] = useState<string>('');
  const [targetChatPrompt, setTargetChatPrompt] = useState<string>('');
  const [newChatSignal, setNewChatSignal] = useState<number>(0);

  const clearInitialTargets = useCallback(() => {
    setTargetDocId(null);
    setTargetConvId(null);
    setTargetChatPrompt('');
  }, []);

  const clearInitialQuizTopic = useCallback(() => {
    setTargetQuizTopic('');
  }, []);

  useEffect(() => {
    setActiveSection('dashboard');
    setTargetDocId(null);
    setTargetConvId(null);
    setTargetQuizTopic('');
    setTargetChatPrompt('');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [user?.id]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeSection]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6 bg-[#F1E5DA]">
        <div className="editorial-card rounded-2xl px-7 py-5 text-sm font-medium text-[#171714] flex items-center gap-3">
          <HandDrawnSpark color="#D95732" className="w-5 h-5 shrink-0" />
          <span className="font-cormorant italic text-lg">Preparing your study studio...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPages />;
  }

  return (
    <Layout
      key={user.id}
      activeSection={activeSection}
      onNavigate={setActiveSection}
      onNewChat={() => {
        setTargetConvId(null);
        setTargetDocId(null);
        setTargetChatPrompt('');
        setNewChatSignal((n) => n + 1);
        setActiveSection('chat');
      }}
    >
      {activeSection === 'dashboard' && (
        <DashboardView
          onNavigate={setActiveSection}
          onOpenConversation={(convId) => {
            setTargetConvId(convId);
            setActiveSection('chat');
          }}
          onSelectDocForChat={(docId) => {
            setTargetDocId(docId);
            setActiveSection('chat');
          }}
          onPracticeTopic={(topic) => {
            setTargetQuizTopic(topic);
            setActiveSection('quiz');
          }}
          onAskTopic={(topic) => {
            setTargetConvId(null);
            setTargetDocId(null);
            setTargetChatPrompt(`Explain ${topic} clearly from my workshop notes.`);
            setActiveSection('chat');
          }}
        />
      )}

      {(activeSection === 'upload' || activeSection === 'documents') && (
        <DocumentsView
          focusUpload={activeSection === 'upload'}
          onSelectForChat={(docId) => {
            setTargetDocId(docId);
            setActiveSection('chat');
          }}
          onSelectForFlashcards={(docId) => {
            setTargetDocId(docId);
            setActiveSection('flashcards');
          }}
          onSelectForQuiz={(docId) => {
            setTargetDocId(docId);
            setActiveSection('quiz');
          }}
        />
      )}

      {activeSection === 'chat' && (
        <ChatView
          initialDocumentId={targetDocId}
          initialConversationId={targetConvId}
          initialPrompt={targetChatPrompt}
          newChatSignal={newChatSignal}
          onClearInitialTargets={clearInitialTargets}
        />
      )}

      {activeSection === 'flashcards' && (
        <FlashcardsView initialDocumentId={targetDocId} />
      )}

      {activeSection === 'mind-maps' && (
        <MindMapsView
          initialDocumentId={targetDocId}
          onAskTopic={(topic) => {
            setTargetConvId(null);
            setTargetDocId(null);
            setTargetChatPrompt(`Explain ${topic} clearly from my workshop notes.`);
            setActiveSection('chat');
          }}
          onPracticeTopic={(topic) => {
            setTargetQuizTopic(topic);
            setActiveSection('quiz');
          }}
        />
      )}

      {activeSection === 'quiz' && (
        <QuizView
          initialDocumentId={targetDocId}
          initialTopicHint={targetQuizTopic}
          onClearInitialTopic={clearInitialQuizTopic}
          onViewAnalytics={() => setActiveSection('analytics')}
        />
      )}

      {activeSection === 'exams' && (
        <ExamDeadlinesView
          onPracticeTopic={(topic) => {
            setTargetQuizTopic(topic);
            setActiveSection('quiz');
          }}
          onAskTopic={(topic) => {
            setTargetConvId(null);
            setTargetDocId(null);
            setTargetChatPrompt(`Explain ${topic} clearly from my workshop notes.`);
            setActiveSection('chat');
          }}
        />
      )}

      {activeSection === 'daily-learning' && (
        <DailyLearningView onNavigate={setActiveSection} />
      )}

      {activeSection === 'analytics' && (
        <AnalyticsView
          onNavigate={setActiveSection}
          onRetakeTopicQuiz={(topic) => {
            setTargetQuizTopic(topic);
            setActiveSection('quiz');
          }}
          onAskAboutTopic={(topic) => {
            setTargetConvId(null);
            setTargetDocId(null);
            setTargetChatPrompt(`Explain ${topic} clearly from my workshop notes.`);
            setActiveSection('chat');
          }}
        />
      )}

      {activeSection === 'history' && (
        <HistoryView
          onOpenConversation={(convId) => {
            setTargetConvId(convId);
            setActiveSection('chat');
          }}
          onStartNewChat={() => {
            setTargetConvId(null);
            setTargetDocId(null);
            setTargetChatPrompt('');
            setActiveSection('chat');
          }}
        />
      )}

      {activeSection === 'settings' && <SettingsView />}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceApp />
    </AuthProvider>
  );
}
