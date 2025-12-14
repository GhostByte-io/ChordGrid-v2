/**
 * Music Theory Utilities for ChordGrid
 * Provides chord detection and music theory functions
 */

(function() {
    'use strict';

    // Chromatic scale for note calculations
    const CHROMATIC_SCALE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const CHROMATIC_SCALE_FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

    /**
     * Gets note at a specific fret on a string
     * @param {number} stringIndex - String number (1-based)
     * @param {number} fret - Fret number
     * @param {Object} tuning - Tuning object {1: 'E', 2: 'A', ...}
     * @returns {string|null} Note name
     */
    function getNoteAtFret(stringIndex, fret, tuning) {
        const openNote = tuning[stringIndex];
        if (!openNote) return null;
        
        // Normalize note name (handle both sharps and flats)
        let normalizedNote = openNote;
        if (openNote.includes('#')) {
            normalizedNote = openNote;
        } else if (openNote.includes('b')) {
            // Convert flat to sharp equivalent
            const flatIndex = CHROMATIC_SCALE_FLATS.indexOf(openNote);
            if (flatIndex >= 0) {
                normalizedNote = CHROMATIC_SCALE[flatIndex];
            }
        }
        
        const openNoteIndex = CHROMATIC_SCALE.indexOf(normalizedNote);
        if (openNoteIndex === -1) return null;
        
        const noteIndex = (openNoteIndex + fret) % 12;
        return CHROMATIC_SCALE[noteIndex];
    }

    /**
     * Converts fingering to array of note names
     * @param {Array} fingering - ChordGrid fingering format [{ string: 1, fret: 0 }, ...]
     * @param {Object} tuning - Tuning object
     * @param {number} baseFret - Base/starting fret
     * @returns {Array} Array of note names (may contain duplicates)
     */
    function fingeringToNotes(fingering, tuning, baseFret = 1) {
        const notes = [];
        
        fingering.forEach(({ string, fret }) => {
            if (fret === -1) {
                // Muted string - skip
                return;
            }
            
            // Convert relative fret to absolute if needed
            let absoluteFret = fret;
            if (fret > 0 && baseFret > 1) {
                absoluteFret = baseFret + fret - 1;
            }
            
            const note = getNoteAtFret(string, absoluteFret, tuning);
            if (note) {
                notes.push(note);
            }
        });
        
        return notes;
    }

    /**
     * Detects chord from fingering using basic music theory
     * This is a simplified implementation. For full chord detection,
     * consider using @tonaljs/tonal library.
     * 
     * @param {Array} fingering - ChordGrid fingering format
     * @param {Object} tuning - Tuning object
     * @param {number} baseFret - Base/starting fret
     * @returns {string|null} Chord name (e.g., "C Major", "Am7") or null
     */
    function detectChordFromFingering(fingering, tuning, baseFret = 1) {
        if (!fingering || fingering.length === 0) {
            return null;
        }

        // Convert fingering to notes
        const notes = fingeringToNotes(fingering, tuning, baseFret);
        if (notes.length < 2) {
            return null; // Need at least 2 notes for a chord
        }

        // Remove duplicates and sort
        const uniqueNotes = [...new Set(notes)];
        if (uniqueNotes.length < 2) {
            return null;
        }

        // Try to use @tonaljs/tonal if available
        if (typeof window !== 'undefined' && window.Tonal) {
            try {
                const { Chord } = window.Tonal;
                
                // Try to detect chord from note names
                // Tonal expects notes in a specific format
                const tonalNotes = uniqueNotes.map(note => {
                    // Ensure proper format for Tonal
                    return note;
                });
                
                // Try different chord detection methods
                const detected = Chord.detect(tonalNotes);
                if (detected && detected.length > 0) {
                    return detected[0]; // Return first match
                }
                
                // Try to find chord by analyzing intervals
                const intervals = Chord.intervals(tonalNotes);
                if (intervals && intervals.length > 0) {
                    // Use the root note and intervals to name the chord
                    const root = tonalNotes[0];
                    const chordName = Chord.get(root, intervals);
                    if (chordName) {
                        return chordName;
                    }
                }
            } catch (e) {
                console.debug('Tonal.js chord detection failed, using fallback:', e);
            }
        }

        // Fallback: Basic chord detection using interval analysis
        return detectChordBasic(uniqueNotes);
    }

    /**
     * Basic chord detection using interval analysis
     * @param {Array} notes - Array of note names
     * @returns {string|null} Chord name or null
     */
    function detectChordBasic(notes) {
        if (notes.length < 2) return null;

        // Convert notes to semitone positions
        const semitones = notes.map(note => {
            const index = CHROMATIC_SCALE.indexOf(note);
            return index >= 0 ? index : -1;
        }).filter(s => s >= 0);

        if (semitones.length < 2) return null;

        // Sort and get intervals from root
        semitones.sort((a, b) => a - b);
        const root = semitones[0];
        const intervals = semitones.map(s => (s - root + 12) % 12).sort((a, b) => a - b);

        // Remove duplicates
        const uniqueIntervals = [...new Set(intervals)];

        // Common chord patterns (intervals from root)
        const chordPatterns = {
            'major': [0, 4, 7],
            'minor': [0, 3, 7],
            'diminished': [0, 3, 6],
            'augmented': [0, 4, 8],
            'sus2': [0, 2, 7],
            'sus4': [0, 5, 7],
            'major7': [0, 4, 7, 11],
            'minor7': [0, 3, 7, 10],
            'dominant7': [0, 4, 7, 10],
            'diminished7': [0, 3, 6, 9],
            'halfDiminished7': [0, 3, 6, 10],
            'major9': [0, 4, 7, 11, 2],
            'minor9': [0, 3, 7, 10, 2],
            'add9': [0, 4, 7, 2],
            '6': [0, 4, 7, 9],
            'm6': [0, 3, 7, 9]
        };

        // Find best matching pattern
        let bestMatch = null;
        let bestScore = 0;

        for (const [chordType, pattern] of Object.entries(chordPatterns)) {
            const patternSet = new Set(pattern);
            const matchCount = uniqueIntervals.filter(i => patternSet.has(i)).length;
            const patternMatchCount = pattern.filter(i => uniqueIntervals.includes(i)).length;
            
            // Score based on how many intervals match
            const score = matchCount + (patternMatchCount === pattern.length ? 1 : 0);
            
            if (score > bestScore && matchCount >= Math.min(3, uniqueIntervals.length)) {
                bestScore = score;
                bestMatch = chordType;
            }
        }

        if (bestMatch) {
            const rootNote = CHROMATIC_SCALE[root];
            // Format chord name
            if (bestMatch === 'major') {
                return `${rootNote} Major`;
            } else if (bestMatch === 'minor') {
                return `${rootNote}m`;
            } else if (bestMatch === 'minor7') {
                return `${rootNote}m7`;
            } else if (bestMatch === 'dominant7') {
                return `${rootNote}7`;
            } else if (bestMatch === 'major7') {
                return `${rootNote}Maj7`;
            } else {
                return `${rootNote}${bestMatch}`;
            }
        }

        return null;
    }

    // Export functions to window object
    if (typeof window !== 'undefined') {
        window.MusicTheory = {
            getNoteAtFret: getNoteAtFret,
            fingeringToNotes: fingeringToNotes,
            detectChordFromFingering: detectChordFromFingering,
            detectChordBasic: detectChordBasic
        };
    }

})();
