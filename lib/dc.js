'use client';
// Minimal runtime for the logic classes that come from the Claude Design files (design/*.dc.html).
// A class extends DCLogic, keeps its own state, and returns everything the view needs from renderVals().
import { useEffect, useReducer, useRef } from 'react';

export class DCLogic {
  constructor(props) {
    this.props = props || {};
    this.state = {};
    this._update = null;
  }
  setState(patch) {
    const next = typeof patch === 'function' ? patch(this.state, this.props) : patch;
    this.state = { ...this.state, ...next };
    if (this._update) this._update();
  }
}

export function useDC(Logic, props) {
  const [, rerender] = useReducer((n) => n + 1, 0);
  const ref = useRef(null);
  if (!ref.current) ref.current = new Logic(props);
  const logic = ref.current;
  logic.props = props;
  useEffect(() => {
    logic._update = rerender;
    if (logic.componentDidMount) logic.componentDidMount();
    return () => {
      logic._update = null;
      if (logic.componentWillUnmount) logic.componentWillUnmount();
    };
  }, [logic]);
  return logic.renderVals();
}
