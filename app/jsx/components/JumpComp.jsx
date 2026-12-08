// ##### Jump Component ##### //
{/* This component only renders for published items with a content_type */}

import React from 'react'
import Breakpoints from '../../js/breakpoints.json'
import { Link } from 'react-router-dom'
import { trackEvent } from '../MatomoTracker.jsx'

class JumpComp extends React.Component {
  state = {show: true /* default to true for server-side */}

  componentDidMount() {
    if (!(typeof matchMedia === "undefined")) {
      this.mq = matchMedia("(min-width:"+Breakpoints.screen2+")")
      this.mq.addListener(this.widthChange)
      this.widthChange()
    }
  }

  widthChange = ()=> {
    this.setState({show: this.mq.matches})
  }

  handleClick(e, tabName) {  
    e.preventDefault()
    this.props.changeTab(tabName)
  }

  handleTocClick(e, item) {
    trackEvent("PDF Viewer", "ToC Jump", item.title, parseInt(item.anchor.split('=')[1], 10))
    this.handleClick(e, item.anchor)
  }

  render() {
    let kind = (this.props.genre == 'monograph') ? "Book" : "Article"
    let toc = this.props.attrs.toc && this.props.attrs.toc.divs
    
    return (
      <section className="o-columnbox1" hidden={!this.state.show}>
        <header>
          <h2>Jump To</h2>
        </header>
        <ul className="c-jump">
          <li>
            <Link to="#" onClick={e=>this.handleClick(e, "article_main")}>
              {kind}
            </Link>
            <ul className="c-jump__tree" aria-labelledby="c-jump__label">
              { this.props.attrs.abstract && !toc &&
                <li><Link to="#" onClick={(e)=>this.handleClick(e, "article_abstract")}>Abstract</Link></li> }
              { !toc &&
                <li><Link to="#" onClick={(e)=>this.handleClick(e, "article_main")}>Main Content</Link></li> }
              { toc &&
                toc.map(item =>
                  <li key={item.title}>
                   <Link to="#" onClick={(e)=>this.handleTocClick(e, item)}>{item.title}</Link>
                  </li>
                )
              }
            </ul>
          </li>
          { this.props.attrs.supp_files &&
            <li><Link to="#" onClick={(e)=>this.handleClick(e, "supplemental")}>Supplemental Material</Link></li>
          }
          <li><Link to="#" onClick={(e)=>this.handleClick(e, "metrics")}>Metrics</Link></li>
          <li><Link to="#" onClick={(e)=>this.handleClick(e, "author")}>Author & {kind} Info</Link></li>
        </ul>
      </section>
    )
  }
}

export default JumpComp;
