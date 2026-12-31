// The two things every part of the page needs: finding an element, and telling the player something.
export const $ = id => document.getElementById(id);
export const say = text => { $('hint').textContent = text; };
