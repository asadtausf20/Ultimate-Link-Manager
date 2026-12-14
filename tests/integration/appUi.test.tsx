import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '@/App';
import { db, LOCAL_DEFAULT_USER_ID } from '@/database/dexieDb';
import { createFolder, createLink } from '@/database/repository';

describe('ULM Application UI Integration', () => {
  it('renders dashboard, saves a single URL, and persists it in IndexedDB & All Links view', async () => {
    render(<App />);

    expect(await screen.findByText('Quick Actions')).toBeInTheDocument();
    expect(screen.getByText('Total Saved Links')).toBeInTheDocument();

    // Click "Add Link" quick action
    fireEvent.click(screen.getByRole('button', { name: /^Add Link$/i }));

    const urlInput = await screen.findByPlaceholderText(
      /https:\/\/www\.youtube\.com\/watch\?v=/i
    );
    fireEvent.change(urlInput, {
      target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    });

    const titleInput = screen.getByPlaceholderText(/youtube video/i);
    fireEvent.change(titleInput, { target: { value: 'Sample Robotics Video' } });

    fireEvent.click(screen.getByRole('button', { name: /save link/i }));

    await waitFor(async () => {
      const saved = await db.links.toArray();
      expect(saved).toHaveLength(1);
      expect(saved[0].title).toBe('Sample Robotics Video');
      expect(saved[0].platform).toBe('youtube');
      expect(screen.getByText(/1 item\(s\)/i)).toBeInTheDocument();
    });
  });

  it('extracts bulk text URLs in Import Review and imports selected links', async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: /^Bulk Paste$/i }));

    const textarea = await screen.findByPlaceholderText(/paste anything containing links/i);
    fireEvent.change(textarea, {
      target: {
        value:
          'Check https://github.com/facebook/react and https://www.instagram.com/reel/C8xyz123/',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /extract & review links/i }));

    expect(await screen.findByText('Import Review')).toBeInTheDocument();
    // Auto-loaded preview thumbnails (e.g. YouTube / GitHub OpenGraph) appear in review rows
    expect(
      await screen.findByText(/Auto-loaded up to 30 previews on review stack|Auto-loading thumbnails/i)
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /import 2 selected links/i })
    );

    await waitFor(async () => {
      const saved = await db.links.toArray();
      expect(saved).toHaveLength(2);
      const history = await db.import_history.toArray();
      expect(history).toHaveLength(1);
      expect(history[0].new_count).toBe(2);
    });
  });

  it('supports Sort Inbox visual board: reorders cards and removes a link from Sort Inbox when moved to a folder', async () => {
    const folder = await createFolder(LOCAL_DEFAULT_USER_ID, 'Design Reels', null);
    await createLink({
      userId: LOCAL_DEFAULT_USER_ID,
      originalUrl: 'https://www.instagram.com/reel/REEL999/',
      normalizedUrl: 'https://www.instagram.com/reel/REEL999',
      title: 'Instagram Reel Demo',
      domain: 'instagram.com',
      platform: 'instagram',
      mediaType: 'reel',
      sourceType: 'single',
    });
    await createLink({
      userId: LOCAL_DEFAULT_USER_ID,
      originalUrl: 'https://www.youtube.com/watch?v=YT99999',
      normalizedUrl: 'https://www.youtube.com/watch?v=YT99999',
      title: 'YouTube Demo Video',
      domain: 'youtube.com',
      platform: 'youtube',
      mediaType: 'video',
      sourceType: 'single',
    });

    render(<App />);

    // Open Sort Inbox from Dashboard quick action
    const sortBtn = await screen.findByRole('button', { name: /Sort Inbox \(2\)/i });
    fireEvent.click(sortBtn);

    expect((await screen.findAllByText('Instagram Reel Demo')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('YouTube Demo Video').length).toBeGreaterThan(0);

    // Reorder: move the first card later
    const moveLaterButtons = screen.getAllByRole('button', { name: /move link later/i });
    fireEvent.click(moveLaterButtons[0]);

    // Move Instagram Reel Demo into Design Reels folder using its card dropdown
    const folderSelect = screen.getByLabelText('Move Instagram Reel Demo to folder');
    fireEvent.change(folderSelect, { target: { value: folder.id } });

    // Instagram Reel Demo should leave Sort Inbox immediately and remain in Design Reels folder
    await waitFor(() => {
      expect(screen.queryByText('Instagram Reel Demo')).not.toBeInTheDocument();
      expect(screen.getAllByText('YouTube Demo Video').length).toBeGreaterThan(0);
    });

    const moved = (await db.links.toArray()).find(
      (l) => l.title === 'Instagram Reel Demo'
    );
    expect(moved?.folder_id).toBe(folder.id);
  });
});
