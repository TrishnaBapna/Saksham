import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { AshaDemoPage } from '../pages/demo/AshaDemoPage.js';
import { AshaInteractiveCompanion2D } from '../features/ai-companion/components/AshaInteractiveCompanion2D.js';
import {
  getActiveSpeechProvider,
  kokoroSpeechProvider,
  webSpeechProvider,
  wordToViseme,
} from '../services/speechProvider.js';

// Mock Canvas getContext & SpeechSynthesis
beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    rotate: vi.fn(),
    roundRect: vi.fn(),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    measureText: vi.fn().mockReturnValue({ width: 50 }),
  }) as any;

  if (typeof window !== 'undefined') {
    window.speechSynthesis = {
      cancel: vi.fn(),
      speak: vi.fn(),
      getVoices: vi.fn().mockReturnValue([]),
    } as any;
    (window as any).SpeechSynthesisUtterance = function MockUtterance(this: any, text: string) {
      this.text = text;
      this.lang = 'en-IN';
      this.rate = 1;
      this.pitch = 1;
    };
  }
});

describe('Asha 2D Face-Only Interactive Companion & SpeechProvider', () => {
  it('renders AshaDemoPage with live demo badges and header links', () => {
    render(
      <BrowserRouter>
        <AshaDemoPage />
      </BrowserRouter>
    );

    expect(screen.getByText(/^Asha\s*2D$/i)).toBeInTheDocument();
    expect(screen.getByText('Live Demo')).toBeInTheDocument();
    expect(screen.getByText('Patient Sanctuary')).toBeInTheDocument();
    expect(screen.getByText('Caregiver Hub')).toBeInTheDocument();
    expect(screen.getByText('Back to Saksham')).toBeInTheDocument();
  });

  it('renders face-only AshaInteractiveCompanion2D canvas (400x400) and controls', () => {
    render(
      <BrowserRouter>
        <AshaInteractiveCompanion2D showControls={true} />
      </BrowserRouter>
    );

    const canvas = screen.getByTestId('asha-interactive-canvas');
    expect(canvas).toHaveAttribute('width', '400');
    expect(canvas).toHaveAttribute('height', '400');
    expect(screen.getByText('Asha 2D Face')).toBeInTheDocument();
    expect(screen.getByText('Companion Studio')).toBeInTheDocument();
    expect(screen.getByText('Face Interaction State')).toBeInTheDocument();
    expect(screen.getByText('Facial Expression (15 Approved)')).toBeInTheDocument();
    expect(screen.getByText('Mouth Visemes (Lip-Sync Shapes)')).toBeInTheDocument();
    expect(screen.queryByText('Gestures & Locomotion')).not.toBeInTheDocument();
  });

  it('allows selecting expressions across all 15 approved expressions', () => {
    render(
      <BrowserRouter>
        <AshaInteractiveCompanion2D showControls={true} />
      </BrowserRouter>
    );

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: '1' } });
    expect(screen.getByText('EXPR_02_HAPPY')).toBeInTheDocument();

    fireEvent.change(select, { target: { value: '9' } });
    expect(screen.getByText('EXPR_10_EXPLAINING')).toBeInTheDocument();
  });

  it('supports interaction states (listening, thinking, reassuring, reset)', () => {
    render(
      <BrowserRouter>
        <AshaInteractiveCompanion2D showControls={true} />
      </BrowserRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Listening' }));
    expect(screen.getByText('STATE_LISTENING')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Thinking' }));
    expect(screen.getByText('STATE_THINKING')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reassuring' }));
    expect(screen.getByText('EXPR_05_REASSURING')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Reset to Calm Face/i }));
    expect(screen.getByText('IDLE_CALM')).toBeInTheDocument();
  });

  it('triggers speech synthesis, handles interruption cleanly, and resets mouth to neutral', () => {
    render(
      <BrowserRouter>
        <AshaInteractiveCompanion2D showControls={true} language="hi" />
      </BrowserRouter>
    );

    fireEvent.click(screen.getByText('Warm Greeting'));
    expect(screen.getByText('SPEECH_ACTIVE')).toBeInTheDocument();
    expect(window.speechSynthesis.speak).toHaveBeenCalled();

    const stopBtn = screen.getByRole('button', { name: /Stop Speech/i });
    fireEvent.click(stopBtn);
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    expect(screen.getByText('SPEECH_INTERRUPTED')).toBeInTheDocument();
  });

  it('evaluates Kokoro fallback, multilingual WebSpeechProvider, and viseme mapping', () => {
    expect(kokoroSpeechProvider.isAvailable()).toBe(false);
    expect(kokoroSpeechProvider.supportsLanguage('ta')).toBe(false);
    expect(getActiveSpeechProvider('kokoro-onnx')).toBe(webSpeechProvider);
    expect(webSpeechProvider.supportsLanguage('ta')).toBe(true);
    expect(webSpeechProvider.supportsLanguage('sat')).toBe(true);
    expect(wordToViseme('namaste')).toBe('aa');
    expect(wordToViseme('hello')).toBe('ee');
    expect(wordToViseme('home')).toBe('oh');
  });

  it('runs requestAnimationFrame loop with reducedMotion, rebinds on mode change, and cleans up', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    try {
      const { rerender, unmount } = render(
        <BrowserRouter>
          <AshaInteractiveCompanion2D mode="sanctuary" showControls={false} reducedMotion={true} />
        </BrowserRouter>
      );

      expect(screen.getByTestId('asha-interactive-canvas')).toBeInTheDocument();
      expect(rafSpy).toHaveBeenCalledTimes(1);

      rafCallbacks[0](16.7);
      const ctxMock = (HTMLCanvasElement.prototype.getContext as any).mock.results[0].value;
      expect(ctxMock.clearRect).toHaveBeenCalled();
      expect(ctxMock.arc).toHaveBeenCalled();
      expect(ctxMock.quadraticCurveTo).toHaveBeenCalled();

      rerender(
        <BrowserRouter>
          <AshaInteractiveCompanion2D mode="standalone" showControls={false} reducedMotion={true} />
        </BrowserRouter>
      );
      expect(cancelSpy).toHaveBeenCalled();
      expect(rafSpy.mock.calls.length).toBeGreaterThanOrEqual(3);

      unmount();
      expect(cancelSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });

  it('falls back cleanly to accessible icon card when 2D canvas context is unavailable', () => {
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(null) as any;

    render(
      <BrowserRouter>
        <AshaInteractiveCompanion2D mode="sanctuary" showControls={false} />
      </BrowserRouter>
    );

    expect(screen.queryByTestId('asha-interactive-canvas')).not.toBeInTheDocument();
    expect(screen.getByText('Asha Companion')).toBeInTheDocument();
  });
});
